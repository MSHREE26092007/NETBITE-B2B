"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  MapPin,
  Minus,
  Phone,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  User,
  X,
  Zap,
} from "lucide-react";
import {
  calcCourierFee,
  calcZoneDistanceKm,
  NETBITE_FLAT_PLATFORM_FEE,
  type ChennaiZone,
  type NetBiteMenuItem,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import { extractIndianTenDigits } from "@/lib/phone";
import {
  BONDABITES_KITCHEN,
  getContextualSidesForItems,
  SPEED_UP_MENU_ITEM,
  SPEED_UP_MENU_ITEM_ID,
  sideOptionToMenuItem,
} from "@/lib/snack-builder-data";
import { useGoogleAuth } from "@/lib/supabase/netbite-hooks";
import type { CartLine } from "@/components/RestaurantGrid";
import { DietBadge } from "@/components/DietBadge";
import { SupabaseAuthCard } from "@/components/SupabaseAuthCard";

export interface CheckoutCustomerDetails {
  name: string;
  phone: string;
  deliveryAddress: string;
  paymentMethod: "upi_delivery" | "cod";
  prepMode: "instant" | "standard";
  prepMins: number;
}

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cartLines: CartLine[];
  selectedZone: ChennaiZone;
  onSetQty: (itemId: string, qty: number) => void;
  onAddSide?: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  onClear: () => void;
  onPlaceOrder: (customer: CheckoutCustomerDetails) => Promise<void>;
}

export function CartDrawer({
  open,
  onClose,
  cartLines,
  selectedZone,
  onSetQty,
  onAddSide,
  onClear,
  onPlaceOrder,
}: CartDrawerProps) {
  const pathname = usePathname();
  const { user, loading: authLoading } = useGoogleAuth();
  const [customerNameDraft, setCustomerName] = useState<string | null>(null);
  const [customerPhoneDraft, setCustomerPhone] = useState<string | null>(null);
  const [deliveryAddressDraft, setDeliveryAddress] = useState<string | null>(null);
  const customerName = customerNameDraft ?? user?.name ?? "";
  const customerPhone = customerPhoneDraft ?? user?.phone ?? "";
  const deliveryAddress =
    deliveryAddressDraft ??
    (selectedZone.isDetected
      ? ""
      : `${selectedZone.landmark}, ${selectedZone.label}, Chennai`);
  const [paymentMethod, setPaymentMethod] = useState<"upi_delivery" | "cod">(
    "upi_delivery"
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [flyingImg, setFlyingImg] = useState<{
    src: string;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const headerBagRef = useRef<HTMLDivElement | null>(null);

  const restaurant = cartLines[0]?.restaurant ?? BONDABITES_KITCHEN;
  const kitchenPrepMins = Math.max(
    10,
    restaurant.prep_mins && restaurant.prep_mins > 0 ? restaurant.prep_mins : 15
  );
  const itemTotal = cartLines.reduce(
    (sum, l) => sum + l.item.offline_price * l.quantity,
    0
  );
  const otherItemTotal = cartLines.reduce(
    (sum, l) => sum + l.item.other_app_price * l.quantity,
    0
  );
  const qtyCount = cartLines.reduce((sum, l) => sum + l.quantity, 0);
  const speedUpActive = cartLines.some(
    (l) => l.item.id === SPEED_UP_MENU_ITEM_ID
  );
  const contextualSides = getContextualSidesForItems(
    cartLines.map((l) => l.item.id)
  );

  const distKm = cartLines[0]?.restaurant
    ? calcZoneDistanceKm(
        selectedZone.lat,
        selectedZone.lng,
        cartLines[0].restaurant.lat,
        cartLines[0].restaurant.lng
      )
    : 2.0;

  const courierFee = calcCourierFee(distKm);
  const grandTotal = itemTotal + NETBITE_FLAT_PLATFORM_FEE + courierFee;
  const otherAppsTotal = otherItemTotal + qtyCount * 12 + 45 + courierFee;
  const saved = Math.max(0, otherAppsTotal - grandTotal);

  function handleAddSideCard(
    side: (typeof contextualSides)[number],
    cardEl: HTMLElement | null
  ) {
    if (!onAddSide) return;
    if (cardEl && headerBagRef.current) {
      const sRect = cardEl.getBoundingClientRect();
      const tRect = headerBagRef.current.getBoundingClientRect();
      setFlyingImg({
        src: side.img,
        startX: sRect.left + sRect.width / 2 - 24,
        startY: sRect.top + 8,
        endX: tRect.left,
        endY: tRect.top,
      });
      window.setTimeout(() => setFlyingImg(null), 600);
    }
    onAddSide(restaurant, sideOptionToMenuItem(side, restaurant.id));
  }

  function handleToggleSpeedUp() {
    if (!onAddSide) return;
    if (speedUpActive) {
      onSetQty(SPEED_UP_MENU_ITEM_ID, 0);
    } else {
      onAddSide(restaurant, {
        ...SPEED_UP_MENU_ITEM,
        restaurant_id: restaurant.id,
      });
    }
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cartLines.length === 0 || submitting) return;

    if (!user) {
      setErrorMsg("Please sign in or create an account before placing an order.");
      return;
    }

    const cleanName = customerName.trim();
    const normalizedIndian = extractIndianTenDigits(customerPhone);
    const cleanAddr = deliveryAddress.trim();

    if (cleanName.length < 2) {
      setErrorMsg("Enter your name so the kitchen can tag your order.");
      return;
    }
    if (!normalizedIndian) {
      setErrorMsg(
        "Enter a valid 10-digit Indian mobile number (starting with 6–9) for rider coordination."
      );
      return;
    }
    if (cleanAddr.length < 6) {
      setErrorMsg(
        "Enter your hostel, PG, flat number, and street delivery address."
      );
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onPlaceOrder({
        name: cleanName,
        phone: `+91 ${normalizedIndian}`,
        deliveryAddress: cleanAddr,
        paymentMethod,
        prepMode: "standard",
        prepMins: kitchenPrepMins,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not place order. Try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            key="cart-drawer-backdrop"
            initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Your NetBite Bag"
            className="flex h-full w-full max-w-md flex-col border-l border-[#262626] bg-[#0D0D0D] text-white shadow-2xl"
          >
            {/* Header */}
            <div
              ref={headerBagRef}
              className="flex items-center justify-between border-b border-[#262626] px-5 py-4"
            >
              <div>
                <h2 className="text-lg font-bold">Your NetBite Bag</h2>
                <p className="text-xs text-[#A1A1AA]">
                  {cartLines.length > 0
                    ? `${restaurant.name} · ${distKm} km to ${selectedZone.label}`
                    : "No items yet"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {cartLines.length > 0 && (
                  <button
                    type="button"
                    onClick={onClear}
                    className="rounded-xl border border-[#262626] p-2 text-[#A1A1AA] hover:text-rose-400"
                    aria-label="Clear cart"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#262626] p-2 text-white hover:border-[#B8FF3B]"
                  aria-label="Close cart"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {cartLines.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-[#262626] bg-[#161616] p-6 text-center">
                  <ShoppingBag className="h-8 w-8 text-[#A1A1AA]" />
                  <p className="mt-3 text-sm font-bold text-white">
                    Your bag is empty
                  </p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Build your custom BondaBites above or browse nearby kitchens at exact counter rates.
                  </p>
                </div>
              ) : (
                <>
                  {/* Items */}
                  <div className="space-y-2.5">
                    {cartLines.map(({ item, quantity }) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[#262626] bg-[#161616] p-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {item.image_url && (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="h-11 w-11 shrink-0 rounded-xl border border-[#262626] bg-[#0D0D0D] object-contain p-1"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-start gap-1.5">
                              <DietBadge isVeg={item.is_veg} size="xs" className="mt-1 shrink-0" />
                              <p className="text-sm font-bold leading-snug text-white">
                                {item.name}
                              </p>
                            </div>
                            {item.description &&
                              item.description !== "Exact offline counter price" && (
                                <p className="mt-0.5 text-[11px] leading-snug text-[#A1A1AA]">
                                  {item.description}
                                </p>
                              )}
                            <p className="font-mono text-xs text-[#A1A1AA]">
                              {item.offline_price === 0
                                ? "Free add-on"
                                : `₹${item.offline_price} counter price × ${quantity}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="flex items-center gap-2 rounded-xl border border-[#262626] bg-[#0D0D0D] px-2 py-1 font-mono text-xs font-bold text-[#B8FF3B]">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() => onSetQty(item.id, quantity - 1)}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span>{quantity}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() => onSetQty(item.id, quantity + 1)}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="w-12 text-right font-mono text-xs font-bold text-white">
                            {item.offline_price === 0
                              ? "Free"
                              : `₹${item.offline_price * quantity}`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Horizontal Swipe Cards: Add a side? */}
                  {onAddSide && (
                    <div className="space-y-2.5 rounded-2xl border border-[#262626] bg-[#161616] p-3.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            Add a <span className="italic text-[#FF5A1F]">side?</span>
                          </h3>
                          <p className="text-[11px] text-[#A1A1AA]">
                            Hot &amp; fresh from the kadai
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Scroll sides right"
                          onClick={() =>
                            carouselRef.current?.scrollBy({
                              left: 160,
                              behavior: "smooth",
                            })
                          }
                          className="grid h-7 w-7 place-items-center rounded-full bg-[#FF5A1F] text-white"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>

                      <div
                        ref={carouselRef}
                        className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 scrollbar-none"
                      >
                        {contextualSides.map((side) => {
                          const sideQty =
                            cartLines.find((l) => l.item.id === side.id)
                              ?.quantity ?? 0;
                          return (
                            <div
                              key={side.id}
                              className={`flex w-[132px] shrink-0 snap-start flex-col justify-between gap-2 rounded-2xl border p-2.5 transition ${
                                sideQty > 0
                                  ? "border-[#FF5A1F] bg-[#0D0D0D]"
                                  : "border-[#262626] bg-[#0D0D0D]"
                              }`}
                            >
                              <img
                                src={side.img}
                                alt={side.name}
                                className="mx-auto h-16 w-full object-contain"
                              />
                              <div>
                                <div className="flex items-center gap-1">
                                  <DietBadge isVeg={side.isVeg} size="xs" />
                                  <p className="truncate text-xs font-bold text-white">
                                    {side.name}
                                  </p>
                                </div>
                                <div className="mt-1.5 flex items-center justify-between gap-1">
                                  <span className="font-mono text-xs font-bold text-[#FF5A1F]">
                                    ₹{side.price}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) =>
                                      handleAddSideCard(
                                        side,
                                        e.currentTarget.closest("div.snap-start")
                                      )
                                    }
                                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition active:scale-95 ${
                                      sideQty > 0
                                        ? "bg-[#B8FF3B] text-[#0D0D0D]"
                                        : "bg-[#FF5A1F] text-white hover:brightness-110"
                                    }`}
                                  >
                                    {sideQty > 0 ? `Added (${sideQty})` : "+ Add"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Make it faster (+₹10) Toggle Card */}
                  {onAddSide && (
                    <div
                      className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                        speedUpActive
                          ? "border-[#FF5A1F] bg-[#FF5A1F]/10"
                          : "border-[#262626] bg-[#161616]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#FF5A1F] text-white">
                          <Zap className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-xs font-bold text-white">
                            Make it faster
                          </p>
                          <p className="text-[11px] text-[#A1A1AA]">
                            Priority lane in the kitchen (~2 min faster dispatch)
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleSpeedUp}
                        className={`shrink-0 rounded-full px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                          speedUpActive
                            ? "bg-[#B8FF3B] text-[#0D0D0D]"
                            : "bg-[#FF5A1F] text-white hover:brightness-110"
                        }`}
                      >
                        {speedUpActive ? "Boosted ✓" : "+₹10 Speed up"}
                      </button>
                    </div>
                  )}

                  {/* Honest Real-Time Kitchen Operations Estimate */}
                  <div className="space-y-1.5 rounded-2xl border border-[#262626] bg-[#161616] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                        Live Kitchen Operations
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#B8FF3B]/35 bg-[#B8FF3B]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                        <Clock className="h-3 w-3" />
                        Est. ~{kitchenPrepMins} mins
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                      Kitchen receives your order live, sets real cooking time (~{kitchenPrepMins} mins), and updates each stage (Accepted → Preparing → Ready) in real time.
                    </p>
                  </div>

                  {/* Step 1: Mandatory Account Gate before Payment & Order Placement */}
                  {authLoading ? (
                    <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4 text-xs text-[#A1A1AA]">
                      Checking your NetBite account…
                    </div>
                  ) : !user ? (
                    <div className="space-y-3 rounded-2xl border-2 border-[#B8FF3B]/60 bg-[#161616] p-4">
                      <div>
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#B8FF3B]">
                          <Lock className="h-3.5 w-3.5" />
                          Create Account or Sign In Required
                        </span>
                        <p className="mt-1 text-xs text-[#A1A1AA]">
                          Sign in with Google or create your instant account below to unlock Payment Options &amp; place this order. Your session stays active after checkout!
                        </p>
                      </div>
                      <SupabaseAuthCard
                        defaultTab="password"
                        defaultMode="signup"
                        redirectPath={`${pathname || "/"}?open_cart=1`}
                        onAuthenticated={() => setErrorMsg(null)}
                      />
                    </div>
                  ) : (
                    <form
                      id="netbite-checkout-form"
                      onSubmit={handleCheckoutSubmit}
                      className="space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/10 px-3.5 py-2.5 text-xs">
                        <div className="flex min-w-0 items-center gap-2 text-[#B8FF3B]">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span className="truncate font-semibold">
                            Signed in as {user.name ?? user.email ?? user.phone}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-[#A1A1AA]">
                          Active
                        </span>
                      </div>

                      {/* Delivery Details for Live Kitchen Dispatch */}
                      <div className="space-y-2.5 rounded-2xl border border-[#262626] bg-[#161616] p-4">
                        <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                          Drop Details (Sent Live to Kitchen)
                        </span>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                          <input
                            type="text"
                            required
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder="Your name (e.g. Aarav S)"
                            className="w-full rounded-xl border border-[#262626] bg-[#0D0D0D] py-2 pl-9 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                          />
                        </div>
                        <div className="relative">
                          <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                          <input
                            type="tel"
                            required
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            placeholder="Phone / WhatsApp (+91 98XXX XXXXX)"
                            className="w-full rounded-xl border border-[#262626] bg-[#0D0D0D] py-2 pl-9 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                          />
                        </div>
                        <div className="relative">
                          <MapPin className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#B8FF3B]" />
                          <textarea
                            rows={2}
                            required
                            value={deliveryAddress}
                            onChange={(e) => {
                              setDeliveryAddress(e.target.value);
                            }}
                            placeholder={`Flat / Hostel / PG & Street (${selectedZone.label}, Chennai)`}
                            className="w-full rounded-xl border border-[#262626] bg-[#0D0D0D] py-2 pl-9 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                          />
                        </div>
                      </div>

                      {/* Pay Directly on Delivery */}
                      <div className="space-y-2 rounded-2xl border border-[#262626] bg-[#161616] p-4">
                        <span className="block font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                          Payment Mode (Zero Surcharge)
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("upi_delivery")}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                              paymentMethod === "upi_delivery"
                                ? "border-[#B8FF3B] bg-[#B8FF3B]/15 text-[#B8FF3B]"
                                : "border-[#262626] bg-[#0D0D0D] text-[#A1A1AA] hover:text-white"
                            }`}
                          >
                            <QrCode className="h-4 w-4 shrink-0" />
                            <span>UPI QR on Delivery</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("cod")}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                              paymentMethod === "cod"
                                ? "border-[#B8FF3B] bg-[#B8FF3B]/15 text-[#B8FF3B]"
                                : "border-[#262626] bg-[#0D0D0D] text-[#A1A1AA] hover:text-white"
                            }`}
                          >
                            <Banknote className="h-4 w-4 shrink-0" />
                            <span>Cash on Delivery</span>
                          </button>
                        </div>
                        <p className="font-mono text-[10px] text-[#A1A1AA]">
                          {paymentMethod === "cod"
                            ? "Bill remains UNPAID until you hand over cash to the rider on delivery."
                            : "Scan the kitchen's UPI QR code when the rider reaches your door."}
                        </p>
                      </div>
                    </form>
                  )}

                  {/* Transparent Itemized Receipt */}
                  <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                        Transparent Bill
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#B8FF3B]">
                        <ShieldCheck className="h-3 w-3" /> No Cap
                      </span>
                    </div>

                    <div className="space-y-2 font-mono text-xs text-[#A1A1AA]">
                      <div className="flex justify-between">
                        <span>Item Total (Offline Menu)</span>
                        <span className="text-white">₹{itemTotal}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Flat NetBite Platform Fee</span>
                        <span className="text-[#B8FF3B]">+₹15</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Direct Bike Courier ({distKm} km)</span>
                        <span className="text-white">+₹{courierFee}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Menu Markup</span>
                        <span className="font-bold text-[#B8FF3B]">₹0</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Forced Tip / Packaging Tax</span>
                        <span className="font-bold text-[#B8FF3B]">₹0</span>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-dashed border-[#262626] pt-3">
                      <span className="text-sm font-bold text-white">
                        Grand Total
                      </span>
                      <span className="font-mono text-xl font-bold text-[#B8FF3B]">
                        ₹{grandTotal}
                      </span>
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-xl border border-rose-400 bg-rose-950/90 p-3 text-xs font-medium text-rose-100"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                      <span>{errorMsg}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer CTA */}
            {cartLines.length > 0 && (
              <div className="space-y-2.5 border-t border-[#262626] bg-[#161616] px-5 py-4">
                <div className="flex items-center justify-between rounded-xl border border-[#B8FF3B]/35 bg-[#B8FF3B]/10 px-3 py-2 text-xs font-bold">
                  <span className="text-white">
                    Other apps est. (~₹{otherAppsTotal})
                  </span>
                  <span className="font-mono text-[#B8FF3B]">
                    You save ₹{saved}
                  </span>
                </div>
                {user ? (
                  <button
                    type="submit"
                    form="netbite-checkout-form"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] py-3.5 text-sm font-bold text-[#0D0D0D] shadow-[0_0_24px_rgba(184,255,59,0.28)] transition hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
                  >
                    {submitting
                      ? "Sending to Restaurant Kitchen…"
                      : `${paymentMethod === "cod" ? "Confirm COD Order" : "Confirm UPI Order"} · ₹${grandTotal}`}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <div className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3.5 text-xs font-bold text-[#A1A1AA]">
                    <Lock className="h-3.5 w-3.5 text-[#B8FF3B]" />
                    <span>Sign in or create an account above to place order</span>
                  </div>
                )}
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
    {flyingImg && (
      <motion.img
        key={`fly-${flyingImg.startX}-${flyingImg.startY}`}
        src={flyingImg.src}
        alt=""
        initial={{
          position: "fixed",
          left: flyingImg.startX,
          top: flyingImg.startY,
          width: 48,
          height: 48,
          opacity: 1,
          scale: 1,
          zIndex: 100,
        }}
        animate={{
          left: flyingImg.endX + 120,
          top: flyingImg.endY + 14,
          opacity: 0.15,
          scale: 0.35,
        }}
        transition={{ duration: 0.55, ease: "easeInOut" }}
        className="pointer-events-none object-contain"
      />
    )}
    </>
  );
}

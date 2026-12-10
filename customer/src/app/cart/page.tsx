"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Banknote, CheckCircle2, LocateFixed, Lock, Navigation, QrCode } from "lucide-react";
import { BillPanel } from "@/components/bill-breakdown";
import { ComparePanel } from "@/components/compare-panel";
import { LocationAccuracyMap } from "@/components/LocationAccuracyMap";
import { SupabaseAuthCard } from "@/components/SupabaseAuthCard";
import { Button, Input, Label } from "@/components/ui";
import { detectCustomerLocation } from "@/lib/client-location";
import { buildBill, PLATFORM_FEE } from "@/lib/pricing";
import { saveOrderToCustomerHistory } from "@/lib/supabase";
import { useGoogleAuth } from "@/lib/supabase/netbite-hooks";
import { useCart } from "@/store/cart";
import { useLocationStore } from "@/store/location";
import { formatINR } from "@/lib/utils";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface LiveDeliveryEstimate {
  deliveryFee: number;
  distanceKm: number;
  totalEtaMins: number;
  pickupStreet?: string;
  dropStreet?: string;
  routeSource?: "osrm" | "estimated";
  quoteToken?: string;
  note?: string;
}

export default function CartPage() {
  const router = useRouter();
  const cart = useCart();
  const { user, loading: authLoading } = useGoogleAuth();
  const selectedLoc = useLocationStore((s) => s.location);
  const setLocation = useLocationStore((s) => s.setLocation);
  const [paying, setPaying] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState<string | null>(null);
  const [line1, setLine1] = useState("");
  const [areaDraft, setArea] = useState<string | null>(null);
  const [customerNameDraft, setCustomerName] = useState<string | null>(null);
  const [customerPhoneDraft, setCustomerPhone] = useState<string | null>(null);
  const area = areaDraft ?? selectedLoc.area ?? "";
  const customerName = customerNameDraft ?? user?.name ?? "";
  const customerPhone = customerPhoneDraft ?? user?.phone ?? "";
  const [paymentMethod, setPaymentMethod] = useState<
    "upi_delivery" | "cod" | "razorpay"
  >("upi_delivery");
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const customerLat = selectedLoc.lat;
  const customerLng = selectedLoc.lng;
  const [liveEstimate, setLiveEstimate] = useState<LiveDeliveryEstimate | null>(
    null
  );
  const autoChecked = useRef(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payments/razorpay", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ configured?: boolean }>) : null))
      .then((d) => {
        if (!cancelled && d?.configured) {
          setRazorpayConfigured(true);
          setPaymentMethod("razorpay");
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (autoChecked.current || selectedLoc.hasUserSelected) return;
    autoChecked.current = true;
    let cancelled = false;
    detectCustomerLocation({ promptGps: false }).then((res) => {
      if (cancelled || !res || res.method === "fallback") return;
      setLocation(res.location);
      if (res.note) setLocNote(res.note);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedLoc.hasUserSelected, setLocation]);

  async function refreshLocation() {
    setLocating(true);
    setLocNote(null);
    try {
      const res = await detectCustomerLocation({ promptGps: true });
      if (res) {
        setLocation(res.location);
        setLocNote(res.note);
      } else {
        setLocNote("Could not detect current location. Using saved area.");
      }
    } finally {
      setLocating(false);
    }
  }

  useEffect(() => {
    if (!cart.restaurantLat || !cart.restaurantLng) return;
    let cancelled = false;
    fetch("/api/delivery/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantLat: cart.restaurantLat,
        restaurantLng: cart.restaurantLng,
        customerLat,
        customerLng,
        prepMins: cart.prepMins,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && typeof d.deliveryFee === "number") {
          setLiveEstimate({
            deliveryFee: d.deliveryFee,
            distanceKm: d.distanceKm,
            totalEtaMins: d.totalEtaMins,
            pickupStreet: d.pickupStreet,
            dropStreet: d.dropStreet,
            routeSource: d.routeSource,
            quoteToken: typeof d.quoteToken === "string" ? d.quoteToken : undefined,
            note: d.note,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setLiveEstimate(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    cart.restaurantLat,
    cart.restaurantLng,
    cart.prepMins,
    customerLat,
    customerLng,
  ]);

  const displayBill = useMemo(() => {
    if (
      !cart.restaurantLat ||
      !cart.restaurantLng ||
      cart.items.length === 0
    ) {
      return null;
    }
    return buildBill({
      items: cart.items,
      restaurantLat: cart.restaurantLat,
      restaurantLng: cart.restaurantLng,
      customerLat,
      customerLng,
      prepMins: cart.prepMins,
      platformFee: PLATFORM_FEE,
      deliveryFeeOverride: liveEstimate?.deliveryFee,
      distanceKmOverride: liveEstimate?.distanceKm,
      etaMinsOverride: liveEstimate?.totalEtaMins,
    });
  }, [cart, customerLat, customerLng, liveEstimate]);

  async function checkout() {
    if (!displayBill || !cart.restaurantId) return;
    if (!user) {
      setCheckoutError("Please sign in or create an account before placing an order.");
      return;
    }
    if (customerName.trim().length < 2) {
      setCheckoutError("Enter your contact name (at least 2 characters).");
      return;
    }
    const digits = customerPhone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setCheckoutError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (line1.trim().length < 5) {
      setCheckoutError("Enter a complete street / hostel / house delivery address.");
      return;
    }
    setCheckoutError(null);
    setPaying(true);
    try {
      const drop_address = {
        line1: line1.trim(),
        area: area.trim(),
        city: selectedLoc.city || "Chennai",
        lat: customerLat,
        lng: customerLng,
      };

      const createRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: cart.restaurantId,
          customer_name: customerName.trim(),
          customer_phone: `+91${digits}`,
          items: cart.items,
          item_total: displayBill.itemTotal,
          gst_amount: displayBill.gstAmount,
          delivery_fee: displayBill.deliveryFee,
          platform_fee: displayBill.platformFee,
          grand_total: displayBill.grandTotal,
          drop_address,
          customer_lat: customerLat,
          customer_lng: customerLng,
          estimated_savings: displayBill.estimatedSavings,
          prep_mins: cart.prepMins,
          payment_method: paymentMethod,
          delivery_quote_token: liveEstimate?.quoteToken,
        }),
      });
      const createPayload = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createPayload.error ?? "Order create failed");
      }
      const { order } = createPayload as {
        order?: {
          id?: string;
          item_total?: number;
          delivery_fee?: number;
          grand_total?: number;
          estimated_savings?: number;
          prep_mins?: number;
          created_at?: string;
        };
      };
      if (!order?.id) throw new Error("Order create failed");

      const orderId = order.id;
      const placedSnapshot = {
        id: orderId,
        user_id: user.id ?? null,
        restaurant_id: cart.restaurantId,
        restaurant_name: cart.restaurantName || "NetBite Partner Kitchen",
        zone_label: area || selectedLoc.city || "Chennai",
        customer_name: customerName.trim(),
        customer_phone: `+91${digits}`,
        delivery_address: [drop_address.line1, drop_address.area, drop_address.city]
          .filter(Boolean)
          .join(", "),
        items: cart.items.map((item) => ({
          menu_item_id: item.menu_item_id,
          name: item.name,
          offline_price: Number(item.offline_price),
          other_app_price: Math.round(Number(item.offline_price) * 1.32),
          quantity: Number(item.quantity),
          is_veg: Boolean(item.is_veg),
        })),
        item_total: Number(order.item_total ?? displayBill.itemTotal),
        platform_fee: 15 as const,
        markup_fee: 0 as const,
        tip_fee: 0 as const,
        delivery_fee: Number(order.delivery_fee ?? displayBill.deliveryFee),
        grand_total: Number(order.grand_total ?? displayBill.grandTotal),
        other_apps_total: displayBill.aggregatorCompareTotal,
        savings: Number(order.estimated_savings ?? displayBill.estimatedSavings),
        status: "ORDER_CONFIRMED" as const,
        live_status: "new" as const,
        payment_method: paymentMethod,
        prep_mode: "standard" as const,
        prep_mins: Number(order.prep_mins ?? cart.prepMins ?? 15),
        created_at: order.created_at ?? new Date().toISOString(),
      };

      const completeOrderRedirect = (payStatus: "pending" | "paid") => {
        saveOrderToCustomerHistory({
          ...placedSnapshot,
          payment_status: payStatus,
        });
        fetch("/api/zoho/sync-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId }),
        }).catch(() => {});
        cart.clear();
        router.push(`/orders/${orderId}`);
      };

      if (paymentMethod === "upi_delivery" || paymentMethod === "cod") {
        completeOrderRedirect("pending");
        return;
      }

      const payRes = await fetch("/api/payments/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          orderId,
        }),
      });
      const pay = await payRes.json();
      if (!payRes.ok) throw new Error(pay.error ?? "Payment setup failed");

      if (pay.demo) {
        const verifyRes = await fetch("/api/payments/razorpay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "verify",
            orderId,
            razorpay_order_id: pay.razorpayOrderId,
            razorpay_payment_id: `pay_demo_${Date.now()}`,
          }),
        });
        if (!verifyRes.ok) {
          const verifyPayload = await verifyRes.json();
          throw new Error(verifyPayload.error ?? "Demo payment verification failed");
        }
        completeOrderRedirect("paid");
        return;
      }

      const ok = await loadRazorpayScript();
      if (!ok || !window.Razorpay) throw new Error("Razorpay SDK failed to load");

      const rzp = new window.Razorpay({
        key: pay.keyId,
        amount: pay.amount,
        currency: "INR",
        name: "NetBite",
        description: `Order from ${cart.restaurantName}`,
        order_id: pay.razorpayOrderId,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/payments/razorpay", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "verify",
              orderId,
              ...response,
            }),
          });
          if (!verifyRes.ok) {
            const verifyPayload = await verifyRes.json();
            setCheckoutError(
              verifyPayload.error ?? "Payment could not be verified. Please contact support."
            );
            return;
          }
          completeOrderRedirect("paid");
        },
        theme: { color: "#10B981" },
      });
      rzp.open();
    } catch (e) {
      console.error(e);
      setCheckoutError(
        e instanceof Error ? e.message : "Checkout failed. Please try again."
      );
    } finally {
      setPaying(false);
    }
  }

  if (cart.items.length === 0 || !displayBill) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center">
        <p className="font-[family-name:var(--font-display)] text-lg font-bold text-slate-900">
          Cart is empty
        </p>
        <p className="mt-1 text-sm text-slate-500">
          Pick a neighbourhood restaurant at dine-in prices.
        </p>
        <Link href="/" className="mt-4 inline-block">
          <Button>Browse restaurants</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-slate-900">
          Your cart
        </h1>
        <p className="text-sm text-slate-500">{cart.restaurantName}</p>
      </div>

      <ul className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
        {cart.items.map((item) => (
          <li
            key={item.menu_item_id}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <div>
              <p className="font-semibold text-slate-900">
                {item.quantity}× {item.name}
              </p>
              <p className="text-xs text-slate-500">
                {formatINR(item.offline_price)} offline
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold"
                onClick={() =>
                  cart.setQty(item.menu_item_id, item.quantity - 1)
                }
              >
                −
              </button>
              <span className="font-semibold">
                {formatINR(item.offline_price * item.quantity)}
              </span>
              <button
                type="button"
                className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold"
                onClick={() =>
                  cart.setQty(item.menu_item_id, item.quantity + 1)
                }
              >
                +
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Pickup &amp; drop route
          </h2>
          <button
            type="button"
            onClick={refreshLocation}
            disabled={locating}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-100 disabled:opacity-60"
          >
            <LocateFixed
              className={`h-3.5 w-3.5 ${locating ? "animate-spin" : ""}`}
            />
            {locating ? "Locating…" : "Detect location"}
          </button>
        </div>

        <div className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200/70">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
            <Navigation className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              {displayBill.distanceKm} km{" "}
              {liveEstimate?.routeSource === "osrm" ? "road route" : "route"} ·
              Delivery fare {formatINR(displayBill.deliveryFee)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Pickup: {cart.restaurantName}
            {liveEstimate?.pickupStreet ? ` (${liveEstimate.pickupStreet})` : ""} →
            Drop: {selectedLoc.label}
            {liveEstimate?.dropStreet ? ` (${liveEstimate.dropStreet})` : ""}
          </p>
        </div>

        {locNote && (
          <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
            {locNote}
          </p>
        )}

        <div className="mb-3">
          <LocationAccuracyMap
            lat={customerLat}
            lng={customerLng}
            label={selectedLoc.label}
            accuracyMeters={selectedLoc.accuracyMeters}
            detectionMethod={selectedLoc.detectionMethod}
            onPickCoords={(pickedLat, pickedLng) => {
              setLocation({
                ...selectedLoc,
                label: "Pinned Drop Spot",
                area: "Pinned Drop Spot",
                lat: pickedLat,
                lng: pickedLng,
                isCurrentLocation: false,
                hasUserSelected: true,
                detectionMethod: "search",
                accuracyMeters: undefined,
              });
              setLocNote(`Pin moved to ${pickedLat.toFixed(4)}, ${pickedLng.toFixed(4)}`);
              fetch(`/api/geocode?lat=${pickedLat}&lng=${pickedLng}`)
                .then((r) => (r.ok ? (r.json() as Promise<{ label?: string; area?: string; city?: string }>) : null))
                .then((g) => {
                  if (!g?.area) return;
                  setLocation({
                    label: g.label || g.area,
                    area: g.area,
                    city: g.city || "Chennai",
                    lat: pickedLat,
                    lng: pickedLng,
                    isCurrentLocation: false,
                    hasUserSelected: true,
                    detectionMethod: "search",
                  });
                })
                .catch(() => {});
            }}
            compact
            theme="light"
          />
        </div>

        <Label>Address line</Label>
        <Input
          placeholder="House / Flat no., Building, Street"
          value={line1}
          onChange={(e) => setLine1(e.target.value)}
        />
        <div className="mt-2">
          <Label>Area</Label>
          <Input
            placeholder="Area / Neighbourhood"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          />
        </div>
          <div className="mt-2">
            <Label>Contact name</Label>
            <Input
              autoComplete="name"
              placeholder="Name for the courier"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>
          <div className="mt-2">
            <Label>Contact phone</Label>
            <Input
              autoComplete="tel"
              inputMode="tel"
              placeholder="10-digit mobile number"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />
          </div>
      </div>

      <BillPanel bill={displayBill} />

      <ComparePanel bill={displayBill} />

      {authLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          Checking your NetBite account…
        </div>
      ) : !user ? (
        <div className="space-y-3 rounded-2xl border border-[#262626] bg-[#161616] p-4 text-white">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#B8FF3B]">
              <Lock className="h-3.5 w-3.5" />
              Create Account or Sign In to Unlock Payment
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Sign in with Google or create your account below before choosing your payment method and placing the order.
            </p>
          </div>
          <SupabaseAuthCard
            defaultTab="password"
            defaultMode="signup"
            redirectPath="/cart"
            onAuthenticated={() => setCheckoutError(null)}
          />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Signed in as {user.name ?? user.email ?? user.phone}
            </span>
            <span className="font-mono text-[10px] font-bold uppercase text-emerald-700">
              Account Active
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="mb-2 text-xs font-bold text-slate-900">Payment Method</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod("upi_delivery")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "upi_delivery"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                UPI QR on Delivery
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod("cod")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  paymentMethod === "cod"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                <Banknote className="h-3.5 w-3.5" />
                Cash on Delivery
              </button>
              {razorpayConfigured && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod("razorpay")}
                  className={`col-span-2 flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    paymentMethod === "razorpay"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  Pay Online Now (Razorpay UPI / Card)
                </button>
              )}
            </div>
          </div>

          {checkoutError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{checkoutError}</span>
            </div>
          )}

          <Button
            size="lg"
            className="w-full"
            disabled={paying}
            onClick={checkout}
          >
            {paying
              ? "Processing…"
              : paymentMethod === "razorpay"
                ? `Pay ${formatINR(displayBill.grandTotal)} via Razorpay`
                : paymentMethod === "cod"
                  ? `Confirm COD Order · ${formatINR(displayBill.grandTotal)}`
                  : `Confirm UPI-on-Delivery · ${formatINR(displayBill.grandTotal)}`}
          </Button>
          <p className="text-center text-xs text-slate-500">
            {paymentMethod === "razorpay"
              ? "Razorpay UPI checkout"
              : "Bill stays UNPAID until you pay the courier on arrival"}
          </p>
        </>
      )}
    </div>
  );
}

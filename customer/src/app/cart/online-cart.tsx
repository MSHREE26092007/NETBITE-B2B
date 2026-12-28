"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LocateFixed, Navigation } from "lucide-react";
import { BillPanel } from "@/components/bill-breakdown";
import { ComparePanel } from "@/components/compare-panel";
import { Button, Input, Label } from "@/components/ui";
import { detectCustomerLocation } from "@/lib/client-location";
import { buildBill, PLATFORM_FEE } from "@/lib/pricing";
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
  note?: string;
}

export default function CartPage() {
  const router = useRouter();
  const cart = useCart();
  const selectedLoc = useLocationStore((s) => s.location);
  const setLocation = useLocationStore((s) => s.setLocation);
  const [paying, setPaying] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState<string | null>(null);
  const [line1, setLine1] = useState("");
  const [area, setArea] = useState(selectedLoc.area || "");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const customerLat = selectedLoc.lat;
  const customerLng = selectedLoc.lng;
  const [liveEstimate, setLiveEstimate] = useState<LiveDeliveryEstimate | null>(
    null
  );
  const autoChecked = useRef(false);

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

  useEffect(() => {
    if (selectedLoc.area) setArea(selectedLoc.area);
  }, [selectedLoc.area]);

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
    setPaying(true);
    try {
      const drop_address = {
        line1,
        area,
        city: selectedLoc.city || "Chennai",
        lat: customerLat,
        lng: customerLng,
      };

      const createRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: cart.restaurantId,
          customer_name: customerName,
          customer_phone: customerPhone,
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
        }),
      });
      const createPayload = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createPayload.error ?? "Order create failed");
      }
      const { order } = createPayload;
      if (!order?.id) throw new Error("Order create failed");

      const payRes = await fetch("/api/payments/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          orderId: order.id,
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
            orderId: order.id,
            razorpay_order_id: pay.razorpayOrderId,
            razorpay_payment_id: `pay_demo_${Date.now()}`,
          }),
        });
        if (!verifyRes.ok) {
          const verifyPayload = await verifyRes.json();
          throw new Error(verifyPayload.error ?? "Demo payment verification failed");
        }
        cart.clear();
        router.push(`/orders/${order.id}`);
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
              orderId: order.id,
              ...response,
            }),
          });
          if (!verifyRes.ok) {
            const verifyPayload = await verifyRes.json();
            alert(verifyPayload.error ?? "Payment could not be verified. Please contact support.");
            return;
          }
          cart.clear();
          router.push(`/orders/${order.id}`);
        },
        theme: { color: "#10B981" },
      });
      rzp.open();
    } catch (e) {
      console.error(e);
      alert("Checkout failed. Please try again.");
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

      <Button
        size="lg"
        className="w-full"
        disabled={paying}
        onClick={checkout}
      >
        {paying ? "Processing…" : `Pay ${formatINR(displayBill.grandTotal)} via UPI`}
      </Button>
      <p className="text-center text-xs text-slate-500">
        Razorpay UPI checkout
      </p>
    </div>
  );
}

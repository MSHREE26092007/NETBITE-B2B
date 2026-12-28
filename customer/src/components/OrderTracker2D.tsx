"use client";

import Image from "next/image";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  BellRing,
  Bike,
  Check,
  Copy,
  FileText,
  Flame,
  Headset,
  MapPin,
  Radio,
  Share2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { InstantInvoiceModal } from "@/components/InstantInvoiceModal";
import { DietBadge } from "@/components/DietBadge";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import { buildInvoiceFromNetBiteOrder } from "@/lib/invoice";
import type { NetBiteOrder } from "@/lib/netbite-data";
import {
  appendWaitItemToOrder,
  BONDABITES_KITCHEN,
  getContextualSidesForItems,
  resolveCourseFromItemIds,
  SPEED_UP_MENU_ITEM,
  SPEED_UP_MENU_ITEM_ID,
} from "@/lib/snack-builder-data";
import {
  type PartnerOrderStatus,
  subscribeToOrderById,
  saveOrderToCustomerHistory,
} from "@/lib/supabase";

const LIVE_STAGES: Array<{
  key: PartnerOrderStatus;
  label: string;
  sub: string;
  progress: number;
}> = [
  {
    key: "new",
    label: "Sent to Kitchen",
    sub: "Order sent straight to restaurant kitchen — waiting for acceptance.",
    progress: 0.12,
  },
  {
    key: "accepted",
    label: "Accepted",
    sub: "Restaurant accepted your order at exact counter rates.",
    progress: 0.28,
  },
  {
    key: "preparing",
    label: "Preparing",
    sub: "Kitchen is frying fresh in hot oil — zero aggregator commission.",
    progress: 0.5,
  },
  {
    key: "ready",
    label: "Ready for Pickup",
    sub: "Food packed & waiting at the kitchen counter for rider.",
    progress: 0.72,
  },
  {
    key: "picked_up",
    label: "Courier En Route",
    sub: "Rider picked up directly — gliding through Chennai traffic.",
    progress: 0.88,
  },
  {
    key: "delivered",
    label: "Delivered!",
    sub: "Enjoy your food. Zero markup, zero tip guilt.",
    progress: 1,
  },
];

export function OrderTracker2D({
  order,
  onClose,
  onOrderChanged,
}: {
  order: NetBiteOrder | null;
  onClose: () => void;
  onOrderChanged?: (order: NetBiteOrder) => void;
}) {
  const [saving, setSaving] = useState(false);
  const reduceMotion = useReducedMotion();
  const lastStatus = useRef(order?.live_status);
  const [liveStatus, setLiveStatus] = useState<PartnerOrderStatus>(
    order?.live_status ?? "new"
  );
  const [syncMode, setSyncMode] = useState<
    "CONNECTING" | "SUBSCRIBED" | "SANDBOX" | "ERROR"
  >("CONNECTING");
  const [copied, setCopied] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [notifyOn, setNotifyOn] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const { openCallModal } = useVoiceAgent();

  const hasSpeedUp = Boolean(
    order?.items.some((i) => i.menu_item_id === SPEED_UP_MENU_ITEM_ID)
  );
  useEffect(() => {
    if (!order || lastStatus.current === liveStatus) return;
    lastStatus.current = liveStatus;
    if (!notifyOn || liveStatus !== "ready") return;
    setToastMsg("Your food is ready for pickup.");
    if ("Notification" in window && Notification.permission === "granted") {
      try { new Notification("NetBite · Food ready for pickup", { tag: order.id }); } catch { /* in-app alert remains */ }
    }
  }, [liveStatus, notifyOn, order]);

  useEffect(() => {
    if (!order) return;
    setLiveStatus(order.live_status ?? "new");
    setSyncMode("CONNECTING");
    setInvoiceOpen(false);

    const unsubscribe = subscribeToOrderById(order.id, {
      onConnectionChange: (state) => setSyncMode(state),
      onStatusUpdate: (nextStatus) => {
        setLiveStatus((current) =>
          LIVE_STAGES.findIndex(s => s.key === nextStatus) >= LIVE_STAGES.findIndex(s => s.key === current)
            ? nextStatus : current
        );
      },
    });

    return unsubscribe;
  }, [order?.id]);

  if (!order) return null;

  const foundIdx = LIVE_STAGES.findIndex((s) => s.key === liveStatus);
  const stageIdx = foundIdx >= 0 ? foundIdx : 0;
  const activeStage = LIVE_STAGES[stageIdx];

  const riderX = 60 + 280 * activeStage.progress;
  const riderY =
    activeStage.progress < 0.5
      ? 110 - activeStage.progress * 90
      : 65 + (activeStage.progress - 0.5) * 85;

  const kitchenStepIdx = Math.min(3, stageIdx);
  const canAdd = onOrderChanged && order.restaurant_id === BONDABITES_KITCHEN.id && liveStatus === "new";
  const ringCircumference = 2 * Math.PI * 46;
  const ringOffset = ringCircumference * (1 - activeStage.progress);

  const itemIds = order.items.map((i) => i.menu_item_id);
  const contextualSides = getContextualSidesForItems(itemIds);
  const waitQuickAddItems = contextualSides.slice(0, 3);
  const activeCourse = resolveCourseFromItemIds(itemIds);
  const dynamicKitchenSteps = activeCourse.kitchenSteps.map((label) => ({
    label,
  }));

  function triggerQuickToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2400);
  }

  async function handleNotifyToggle() {
    const next = !notifyOn;
    setNotifyOn(next);
    if (next) {
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        try {
          await Notification.requestPermission();
        } catch {
          // ignore
        }
      }
      triggerQuickToast("Ready alerts enabled while this tracker is open.");
    }
  }

  async function addExtra(item: Parameters<typeof appendWaitItemToOrder>[1]) {
    if (saving || !order || !canAdd || !onOrderChanged) return;
    setSaving(true);
    try {
      const updated = appendWaitItemToOrder(order, item);
      const response = await fetch(`/api/netbite/orders/${encodeURIComponent(order.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: item.menu_item_id, expectedTotal: updated.grand_total }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.order) throw new Error(payload.error || "Unable to confirm this change.");
      saveOrderToCustomerHistory(updated);
      onOrderChanged(updated);
      triggerQuickToast(`${item.name} added. New total ₹${updated.grand_total}.`);
      void fetch("/api/zoho/sync-order", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      }).catch(() => {});
    } catch (err) {
      triggerQuickToast(err instanceof Error ? err.message : "Check your order before retrying.");
    } finally {
      setSaving(false);
    }
  }

  function handleSpeedUpInKitchen() {
    if (hasSpeedUp) return;
    void addExtra({
      menu_item_id: SPEED_UP_MENU_ITEM.id,
      name: SPEED_UP_MENU_ITEM.name,
      offline_price: SPEED_UP_MENU_ITEM.offline_price,
      other_app_price: SPEED_UP_MENU_ITEM.other_app_price,
      is_veg: true,
    });
  }

  async function copyFlexReceipt() {
    if (!order) return;
    const text = `⚡ NetBite Savings Flex (${order.id})\nOrdered from ${order.restaurant_name} (${order.zone_label})\nOrder total: ₹${order.grand_total} (Flat ₹15 fee · ₹0 markup · ₹0 tip)\nSaved ₹${order.savings} vs other delivery apps!`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <>
      <AnimatePresence>
        <motion.div
          key={order.id}
          initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-6"
      >
        <motion.div
          initial={{ y: 24, scale: 0.96, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          exit={{ y: 24, scale: 0.96, opacity: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 26 }}
          role="dialog"
          aria-modal="true"
          aria-label="Live order tracker"
          className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-[#262626] bg-[#161616] p-5 text-white shadow-2xl sm:p-7"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[#262626] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-[#B8FF3B]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Live Kitchen &amp; Route · Order #{order.id.slice(0, 8).toUpperCase()}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                    syncMode === "SUBSCRIBED"
                      ? "border-[#B8FF3B]/40 bg-[#B8FF3B]/15 text-[#B8FF3B]"
                      : "border-sky-400/40 bg-sky-500/10 text-sky-300"
                  }`}
                >
                  <Radio className="h-2.5 w-2.5 animate-pulse" />
                  {syncMode === "SUBSCRIBED"
                    ? "Supabase Realtime Connected"
                    : "Live Kitchen Sync"}
                </span>
                <span className="rounded-full border border-[#262626] bg-[#0D0D0D] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#A1A1AA]">
                  {order.payment_method === "cod"
                    ? "Cash on Delivery"
                    : "UPI QR on Delivery · ₹0 Fee"}
                </span>
              </div>
              <h2 className="mt-1.5 text-2xl font-bold">{order.restaurant_name}</h2>
              <p className="text-xs text-[#A1A1AA]">
                Delivering to {order.delivery_address || order.zone_label} ·{" "}
                {activeStage.sub}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close tracker"
              className="rounded-full border border-[#262626] bg-[#0D0D0D] p-2 text-white hover:border-[#B8FF3B]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {toastMsg && (
            <div className="mt-3 rounded-xl border border-[#FF5A1F]/60 bg-[#FF5A1F]/15 px-3 py-2 text-xs font-semibold text-white">
              {toastMsg}
            </div>
          )}

          <div className="mt-5 grid gap-6 md:grid-cols-12">
            {/* Left: Live Looping Kitchen Video + Countdown Ring + 4-Step Kitchen + 2D Route */}
            <div className="space-y-4 md:col-span-7">
              <div className="relative overflow-hidden rounded-2xl border border-[#262626] bg-[#0D0D0D] pb-9">
                <div className="relative aspect-[16/9] w-full overflow-hidden">
                  <video
                    src="/bondabites/cook.mp4"
                    autoPlay={!reduceMotion}
                    loop={!reduceMotion}
                    muted
                    playsInline
                    className="h-full w-full scale-[1.04] object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-black/30" />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[10px] font-bold text-[#FF5A1F] backdrop-blur-sm">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF5A1F]" />
                    COOKING PREVIEW
                  </span>
                </div>

                {/* Circular Countdown Timer Ring */}
                <div className="absolute bottom-1 left-1/2 grid h-24 w-24 -translate-x-1/2 place-items-center rounded-full bg-[#0D0D0D] shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 108 108">
                    <circle
                      cx="54"
                      cy="54"
                      r="46"
                      fill="none"
                      stroke="#262626"
                      strokeWidth="6"
                    />
                    <circle
                      cx="54"
                      cy="54"
                      r="46"
                      fill="none"
                      stroke="#FF5A1F"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      style={{ transition: "stroke-dashoffset 0.8s linear" }}
                    />
                  </svg>
                  <div className="absolute text-center">
                    <span className="block font-mono text-lg font-extrabold text-white">
                      {stageIdx + 1} / {LIVE_STAGES.length}
                    </span>
                    <span className="block text-[9px] text-[#A1A1AA]">
                      order stage
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 Kitchen Steps */}
              <div className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3.5">
                <div className="mb-2.5 text-center">
                  <h3 className="text-base font-bold italic text-white">
                    {activeStage.label}
                  </h3>
                  <p className="text-[11px] text-[#A1A1AA]">{activeStage.sub}</p>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {dynamicKitchenSteps.map((st, idx) => {
                    const done = idx < kitchenStepIdx;
                    const active = idx === kitchenStepIdx;
                    return (
                      <div
                        key={st.label}
                        className="flex flex-col items-center gap-1 text-center"
                      >
                        <span
                          className={`grid h-6 w-6 place-items-center rounded-full border text-[11px] font-bold ${
                            done || (active && kitchenStepIdx === 3)
                              ? "border-[#FF5A1F] bg-[#FF5A1F] text-white"
                              : active
                                ? "animate-pulse border-white bg-[#FF5A1F] text-white shadow-[0_0_12px_rgba(255,90,31,0.6)]"
                                : "border-[#3F3F46] bg-[#161616] text-[#A1A1AA]"
                          }`}
                        >
                          {done || (active && kitchenStepIdx === 3) ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : active ? (
                            <Flame className="h-3.5 w-3.5" />
                          ) : (
                            "○"
                          )}
                        </span>
                        <span
                          className={`text-[10px] leading-tight ${
                            done || active
                              ? "font-bold text-white"
                              : "text-[#A1A1AA]"
                          }`}
                        >
                          {st.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Animated 2D SVG Delivery Route Map */}
              <div className="overflow-hidden rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4">
                <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-[#A1A1AA]">
                  <span>DROP: {order.zone_label.toUpperCase()}</span>
                  <span className="font-bold text-[#B8FF3B]">
                    {activeStage.label}
                  </span>
                </div>

                <svg
                  viewBox="0 0 400 160"
                  className="h-36 w-full"
                  fill="none"
                  aria-label="Animated delivery route map"
                >
                  <g stroke="#1C1C1C" strokeWidth="1">
                    <line x1="0" y1="40" x2="400" y2="40" />
                    <line x1="0" y1="80" x2="400" y2="80" />
                    <line x1="0" y1="120" x2="400" y2="120" />
                    <line x1="100" y1="0" x2="100" y2="160" />
                    <line x1="200" y1="0" x2="200" y2="160" />
                    <line x1="300" y1="0" x2="300" y2="160" />
                  </g>

                  <path
                    d="M 60 110 Q 160 35, 220 75 T 340 105"
                    stroke="#262626"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />

                  <motion.path
                    d="M 60 110 Q 160 35, 220 75 T 340 105"
                    stroke="#B8FF3B"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray="8 6"
                    initial={{ pathLength: 0.12 }}
                    animate={{ pathLength: activeStage.progress }}
                    transition={{ duration: 0.9, ease: "easeInOut" }}
                  />

                  <circle
                    cx="60"
                    cy="110"
                    r="9"
                    fill="#161616"
                    stroke="#FF5A1F"
                    strokeWidth="3"
                  />
                  <text
                    x="42"
                    y="136"
                    fill="#A1A1AA"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    KITCHEN
                  </text>

                  <circle
                    cx="340"
                    cy="105"
                    r="9"
                    fill="#161616"
                    stroke="#B8FF3B"
                    strokeWidth="3"
                  />
                  <text
                    x="322"
                    y="132"
                    fill="#B8FF3B"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    YOU
                  </text>

                  <motion.g
                    animate={{ x: riderX, y: riderY }}
                    transition={{ type: "spring", stiffness: 120, damping: 18 }}
                  >
                    <circle cx="0" cy="0" r="14" fill="rgba(184,255,59,0.22)" />
                    <circle
                      cx="0"
                      cy="0"
                      r="7"
                      fill="#FF5A1F"
                      stroke="#0D0D0D"
                      strokeWidth="2"
                    />
                  </motion.g>
                </svg>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 text-xs">
                <span className="inline-flex items-center gap-2 text-[#A1A1AA]">
                  <Bike className="h-4 w-4 text-[#FF5A1F]" />
                  Waiting for{" "}
                  <span className="font-semibold text-[#B8FF3B]">
                    {order.restaurant_name}
                  </span>{" "}
                  live updates
                </span>
                <span className="inline-flex items-center gap-1 font-mono font-bold text-white">
                  <MapPin className="h-3.5 w-3.5 text-[#B8FF3B]" />
                  {order.zone_label}
                </span>
              </div>
            </div>

            {/* Right: Speed-Up + While You Wait Quick-Add + Savings Flex Receipt */}
            <div className="space-y-4 md:col-span-5">
              {canAdd && (
                <div
                  className={`flex items-center justify-between gap-2.5 rounded-2xl border p-3.5 ${
                    hasSpeedUp
                      ? "border-[#FF5A1F] bg-[#FF5A1F]/10"
                      : "border-[#262626] bg-[#0D0D0D]"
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
                        Priority request before acceptance
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={hasSpeedUp || saving}
                    onClick={handleSpeedUpInKitchen}
                    className={`shrink-0 rounded-full px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                      hasSpeedUp
                        ? "bg-[#B8FF3B] text-[#0D0D0D]"
                        : "bg-[#FF5A1F] text-white hover:brightness-110"
                    }`}
                  >
                    {hasSpeedUp ? "Boosted ✓" : "+₹10 Speed up"}
                  </button>
                </div>
              )}

              {canAdd && (
                <div className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3.5">
                  <div className="mb-2.5 flex items-center gap-2">
                    <span className="text-xs font-bold italic text-white">
                      While you wait
                    </span>
                    <div className="h-[2px] flex-1 rounded-full bg-gradient-to-r from-[#FF5A1F] to-transparent" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {waitQuickAddItems.map((side) => {
                      const existing = order.items.find(
                        (i) => i.menu_item_id === side.id
                      );
                      return (
                        <div
                          key={side.id}
                          className="flex flex-col justify-between gap-1.5 rounded-xl border border-[#262626] bg-[#161616] p-2"
                        >
                          <Image width={100} height={100}
                            src={side.img}
                            alt={side.name}
                            className="mx-auto h-12 w-full object-contain"
                          />
                          <div className="flex items-center gap-1">
                            <DietBadge isVeg={side.isVeg} size="xs" />
                            <p className="truncate text-[10px] font-bold text-white">
                              {side.name}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-bold text-[#FF5A1F]">
                              ₹{side.price}
                            </span>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                void addExtra({
                                  menu_item_id: side.id,
                                  name: side.name,
                                  offline_price: side.price,
                                  other_app_price: side.otherAppPrice,
                                  is_veg: side.isVeg,
                                });
                              }}
                              className={`rounded-full px-2 py-0.5 text-[9px] font-bold transition active:scale-95 ${
                                existing
                                  ? "bg-[#B8FF3B] text-[#0D0D0D]"
                                  : "bg-[#FF5A1F] text-white"
                              }`}
                            >
                              {existing ? `×${existing.quantity} ✓` : "+ Add"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Shareable "NetBite Savings Flex" Receipt Card */}
              <div className="rounded-3xl border-2 border-[#B8FF3B] bg-[#0D0D0D] p-5 shadow-[0_0_32px_rgba(184,255,59,0.16)]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B8FF3B]">
                    NetBite Savings Flex
                  </span>
                  <Share2 className="h-4 w-4 text-[#B8FF3B]" />
                </div>

                <p className="mt-2 font-mono text-3xl font-bold text-[#B8FF3B]">
                  Saved ₹{order.savings}
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  on {order.restaurant_name} vs standard apps (~₹
                  {order.other_apps_total})
                </p>

                <div className="mt-4 space-y-1.5 border-y border-dashed border-[#262626] py-3 font-mono text-xs">
                  {order.items.map((it, idx) => (
                    <div
                      key={`${it.menu_item_id}-${idx}`}
                      className="flex justify-between text-[#A1A1AA]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 pr-2">
                        <DietBadge isVeg={it.is_veg} size="xs" />
                        <span className="truncate">
                          {it.quantity}× {it.name}
                        </span>
                      </span>
                      <span className="text-white">
                        {it.offline_price === 0
                          ? "Free"
                          : `₹${it.offline_price * it.quantity}`}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-1 text-[#A1A1AA]">
                    <span>Flat ₹15 Platform Fee</span>
                    <span className="text-[#B8FF3B]">₹{order.platform_fee}</span>
                  </div>
                  <div className="flex justify-between text-[#A1A1AA]">
                    <span>Direct Bike Dispatch</span>
                    <span className="text-white">₹{order.delivery_fee}</span>
                  </div>
                  <div className="flex justify-between text-[#B8FF3B]">
                    <span>Markup &amp; Forced Tip</span>
                    <span>₹0</span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between font-mono text-sm font-bold">
                  <span>Paid on NetBite</span>
                  <span className="text-[#B8FF3B]">₹{order.grand_total}</span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setInvoiceOpen(true)}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#B8FF3B] py-2.5 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Instant Invoice
                  </button>
                  <button
                    type="button"
                    onClick={handleNotifyToggle}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-bold transition ${
                      notifyOn
                        ? "border-[#FF5A1F] bg-[#FF5A1F]/15 text-[#FF5A1F]"
                        : "border-[#262626] bg-[#161616] text-white hover:border-[#FF5A1F]"
                    }`}
                  >
                    {notifyOn ? (
                      <>
                        <BellRing className="h-3.5 w-3.5" /> Alerts On
                      </>
                    ) : (
                      <>
                        <Bell className="h-3.5 w-3.5 text-[#FF5A1F]" /> Notify me
                      </>
                    )}
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={copyFlexReceipt}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-[#262626] bg-[#161616] py-2 font-mono text-[11px] font-semibold text-white transition hover:border-[#B8FF3B]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#B8FF3B]" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#B8FF3B]" /> Copy Flex
                      </>
                    )}
                  </button>
                  <Link
                    href="/orders"
                    onClick={onClose}
                    className="flex items-center justify-center rounded-xl border border-[#262626] bg-[#161616] py-2 font-mono text-[11px] font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-[#B8FF3B]"
                  >
                    Order History →
                  </Link>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openCallModal(
                      `Hi Priya, I need help with my order ${order.id} from ${order.restaurant_name}.`
                    );
                  }}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#FF5A1F]/40 bg-[#FF5A1F]/10 py-2 font-mono text-[11px] font-bold text-[#FF5A1F] transition hover:bg-[#FF5A1F]/20"
                >
                  <Headset className="h-3.5 w-3.5" />
                  Call Voice Support for This Order
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
      </AnimatePresence>
      <InstantInvoiceModal
        invoice={invoiceOpen ? buildInvoiceFromNetBiteOrder({ ...order, live_status: liveStatus }) : null}
        onClose={() => setInvoiceOpen(false)}
      />
    </>
  );
}

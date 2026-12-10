"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Ban,
  Bell,
  BellRing,
  Bike,
  Check,
  Copy,
  FileText,
  Flame,
  Headset,
  Lock,
  MapPin,
  Radio,
  Share2,
  Snowflake,
  Sparkles,
  Timer,
  X,
  Zap,
} from "lucide-react";
import { InstantInvoiceModal } from "@/components/InstantInvoiceModal";
import { DietBadge } from "@/components/DietBadge";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import { buildInvoiceFromNetBiteOrder } from "@/lib/invoice";
import {
  getCoolingWindowRemainingSecs,
  NETBITE_COOLING_WINDOW_SECS,
  type NetBiteMenuItem,
  type NetBiteOrder,
} from "@/lib/netbite-data";
import {
  COOLING_QUICK_ADD_ITEMS,
  getContextualSidesForItems,
  resolveCourseFromItemIds,
  SPEED_UP_MENU_ITEM,
  SPEED_UP_MENU_ITEM_ID,
} from "@/lib/snack-builder-data";
import {
  type PartnerOrderStatus,
  subscribeToOrderById,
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
    sub: "Kitchen is preparing your dishes fresh — zero aggregator commission.",
    progress: 0.5,
  },
  {
    key: "ready",
    label: "Ready · Cooling Window",
    sub: "Food plated & packed — cooling grace window active before rider pickup.",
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

const COOLING_WINDOW_SECS = NETBITE_COOLING_WINDOW_SECS;

const CANCEL_QUICK_REASONS = [
  "Changed my mind",
  "Forgot to add/modify items",
  "Ordered by mistake",
  "Need faster delivery",
] as const;

export function OrderTracker2D({
  order,
  extraMenuItems = [],
  onClose,
  onAddOrderItem,
  onCancelOrder,
}: {
  order: NetBiteOrder | null;
  extraMenuItems?: NetBiteMenuItem[];
  onClose: () => void;
  onAddOrderItem?: (item: {
    menu_item_id: string;
    name: string;
    offline_price: number;
    other_app_price: number;
    is_veg: boolean;
  }) => Promise<boolean | { ok: boolean; error?: string }> | boolean | void;
  onCancelOrder?: (
    reason?: string
  ) => Promise<{ ok: boolean; error?: string } | void> | void;
  onSwitchPrepMode?: (mode: "instant" | "standard") => void;
}) {
  const [rtState, setRtState] = useState<{
    orderId: string;
    order: NetBiteOrder | null;
    status: PartnerOrderStatus | null;
    syncMode: "CONNECTING" | "SUBSCRIBED" | "SANDBOX" | "ERROR";
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [notifyOn, setNotifyOn] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [cancelPanelOpen, setCancelPanelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_QUICK_REASONS[0]);
  const [cancelling, setCancelling] = useState(false);
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const { openCallModal } = useVoiceAgent();
  const orderRef = useRef(order);

  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  useEffect(() => {
    const targetId = order?.id;
    if (!targetId) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setRtState({
        orderId: targetId,
        order: null,
        status: null,
        syncMode: "CONNECTING",
      });
      setInvoiceOpen(false);
      setCancelPanelOpen(false);
      setCancelling(false);
      setAddingItemId(null);
      setNowMs(Date.now());
    });

    const unsubscribe = subscribeToOrderById(targetId, {
      onConnectionChange: (nextSync) =>
        setRtState((prev) => ({
          orderId: targetId,
          order: prev?.orderId === targetId ? prev.order : null,
          status: prev?.orderId === targetId ? prev.status : null,
          syncMode: nextSync,
        })),
      onStatusUpdate: (nextStatus, updatedRow) => {
        setRtState((prev) => {
          const base =
            (prev?.orderId === targetId ? prev.order : null) ??
            orderRef.current;
          if (!updatedRow || !base) {
            return {
              orderId: targetId,
              order: base,
              status: nextStatus,
              syncMode: prev?.orderId === targetId ? prev.syncMode : "SUBSCRIBED",
            };
          }

          const nextItems =
            Array.isArray(updatedRow.items) && updatedRow.items.length > 0
              ? updatedRow.items.map((it) => {
                  const prevMatch = base.items.find(
                    (p) => p.menu_item_id === it.menu_item_id
                  );
                  const offlinePrice = Number(it.offline_price);
                  return {
                    menu_item_id: it.menu_item_id,
                    name: it.name,
                    offline_price: offlinePrice,
                    other_app_price:
                      prevMatch?.other_app_price ?? Math.round(offlinePrice * 1.32),
                    quantity: Number(it.quantity),
                    is_veg: Boolean(it.is_veg),
                  };
                })
              : base.items;
          const deliveryFee =
            typeof updatedRow.delivery_fee === "number"
              ? updatedRow.delivery_fee
              : base.delivery_fee;
          const nextGrand = Number(updatedRow.grand_total ?? base.grand_total);
          const otherItemTotal = nextItems.reduce(
            (s, i) => s + i.other_app_price * i.quantity,
            0
          );
          const qtyCount = nextItems.reduce((s, i) => s + i.quantity, 0);
          const nextOtherAppsTotal =
            otherItemTotal + qtyCount * 12 + 45 + deliveryFee;

          return {
            orderId: targetId,
            status: nextStatus,
            syncMode: prev?.orderId === targetId ? prev.syncMode : "SUBSCRIBED",
            order: {
              ...base,
              status:
                nextStatus === "cancelled"
                  ? "CANCELLED"
                  : nextStatus === "delivered"
                    ? "DELIVERED"
                    : nextStatus === "picked_up"
                      ? "COURIER_EN_ROUTE"
                      : nextStatus === "preparing" || nextStatus === "ready"
                        ? "KITCHEN_PREPARING"
                        : "ORDER_CONFIRMED",
              live_status: nextStatus,
              items: nextItems,
              item_total: Number(updatedRow.food_total ?? base.item_total),
              grand_total: nextGrand,
              other_apps_total: nextOtherAppsTotal,
              savings: Math.max(0, nextOtherAppsTotal - nextGrand),
              payment_method: updatedRow.payment_method ?? base.payment_method,
              payment_status: updatedRow.payment_status ?? base.payment_status,
              prep_mins:
                typeof updatedRow.prep_mins === "number" && updatedRow.prep_mins > 0
                  ? updatedRow.prep_mins
                  : base.prep_mins,
              accepted_at: updatedRow.accepted_at ?? base.accepted_at,
              cancelled_at: updatedRow.cancelled_at ?? base.cancelled_at,
              cancel_reason: updatedRow.cancel_reason ?? base.cancel_reason,
            },
          };
        });
      },
    });

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      cancelled = true;
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [order?.id]);

  const currentOrder =
    order && rtState?.orderId === order.id && rtState.order ? rtState.order : order;
  if (!currentOrder) return null;

  const propStatus: PartnerOrderStatus =
    currentOrder.status === "CANCELLED" || currentOrder.live_status === "cancelled"
      ? "cancelled"
      : (currentOrder.live_status ?? "new");
  const liveStatus: PartnerOrderStatus =
    order && rtState?.orderId === order.id && rtState.status
      ? rtState.status
      : propStatus;
  const syncMode: "CONNECTING" | "SUBSCRIBED" | "SANDBOX" | "ERROR" =
    order && rtState?.orderId === order.id ? rtState.syncMode : "CONNECTING";

  const hasSpeedUp = Boolean(
    currentOrder.items.some((i) => i.menu_item_id === SPEED_UP_MENU_ITEM_ID)
  );
  const effectivePrepMins =
    typeof currentOrder.prep_mins === "number" && currentOrder.prep_mins > 0
      ? currentOrder.prep_mins
      : 15;
  const totalSecs = Math.max(60, effectivePrepMins * 60);

  const isCancelled =
    liveStatus === "cancelled" || currentOrder.status === "CANCELLED";
  const foundIdx = LIVE_STAGES.findIndex((s) => s.key === liveStatus);
  const stageIdx = foundIdx >= 0 ? foundIdx : 0;
  const activeStage = isCancelled
    ? {
        key: "cancelled" as PartnerOrderStatus,
        label: "Order Cancelled",
        sub: "Cancelled free within the 2-minute cooling window · ₹0 charged.",
        progress: 0,
      }
    : LIVE_STAGES[stageIdx];

  const coolingRemainingSecs = isCancelled
    ? 0
    : getCoolingWindowRemainingSecs(currentOrder.created_at, nowMs);
  const coolingMins = Math.floor(coolingRemainingSecs / 60);
  const coolingRemSecs = coolingRemainingSecs % 60;
  const coolingCountdownText = `${String(coolingMins).padStart(2, "0")}:${String(
    coolingRemSecs
  ).padStart(2, "0")}`;
  const coolingPct = Math.max(
    0,
    Math.min(100, Math.round((coolingRemainingSecs / COOLING_WINDOW_SECS) * 100))
  );
  const isBeforePickup = !["picked_up", "delivered", "cancelled"].includes(
    liveStatus
  );
  const isCoolingWindowOpen =
    !isCancelled && isBeforePickup && coolingRemainingSecs > 0;
  const canAddInCoolingWindow = Boolean(onAddOrderItem) && isCoolingWindowOpen;
  const canCancelInCoolingWindow = Boolean(onCancelOrder) && isCoolingWindowOpen;

  const riderX = 60 + 280 * activeStage.progress;
  const riderY =
    activeStage.progress < 0.5
      ? 110 - activeStage.progress * 90
      : 65 + (activeStage.progress - 0.5) * 85;

  const isWaitingAcceptance = !isCancelled && liveStatus === "new";
  const isReadyOrAfter =
    !isCancelled && ["ready", "picked_up", "delivered"].includes(liveStatus);
  const startedAtMs = Date.parse(currentOrder.accepted_at ?? currentOrder.created_at);
  const elapsedSecs =
    isCancelled || isWaitingAcceptance || Number.isNaN(startedAtMs)
      ? 0
      : Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const remainingSecs = isCancelled
    ? 0
    : isWaitingAcceptance
      ? totalSecs
      : isReadyOrAfter
        ? 0
        : Math.max(0, totalSecs - elapsedSecs);

  // Drive kitchen step progression strictly from live restaurant operations
  const kitchenStepIdx = isCancelled
    ? -1
    : liveStatus === "new"
      ? 0
      : liveStatus === "accepted"
        ? 1
        : liveStatus === "preparing"
          ? 2
          : 3;

  const mins = Math.floor(remainingSecs / 60);
  const secs = remainingSecs % 60;
  const countdownText = isWaitingAcceptance
    ? `~${effectivePrepMins}:00`
    : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  const ringCircumference = 2 * Math.PI * 46;
  const ringPct = isWaitingAcceptance
    ? 0.14
    : isReadyOrAfter
      ? 1
      : totalSecs > 0
        ? remainingSecs / totalSecs
        : 0;
  const ringOffset = ringCircumference * (1 - ringPct);

  const itemIds = currentOrder.items.map((i) => i.menu_item_id);
  const contextualSides = getContextualSidesForItems(itemIds);
  const extraQuickItems = extraMenuItems
    .filter((m) => !itemIds.includes(m.id))
    .slice(0, 3)
    .map((m) => ({
      id: m.id,
      name: m.name,
      price: m.offline_price,
      otherAppPrice: m.other_app_price,
      img: m.image_url,
      description: m.description,
      isVeg: m.is_veg,
    }));
  const waitQuickAddItems = Array.from(
    new Map(
      [...COOLING_QUICK_ADD_ITEMS, ...contextualSides, ...extraQuickItems].map(
        (it) => [it.id, it]
      )
    ).values()
  ).slice(0, 6);

  const activeCourse = resolveCourseFromItemIds(itemIds);
  const dynamicKitchenSteps = activeCourse.kitchenSteps.map((label) => ({
    label,
  }));

  const isPaid = currentOrder.payment_status === "paid";
  const isRefunded = currentOrder.payment_status === "refunded";
  const isCod = currentOrder.payment_method === "cod";
  const paymentBadgeText = isCancelled
    ? isRefunded
      ? "CANCELLED · REFUND INITIATED ✓"
      : "CANCELLED FREE · ₹0 DUE"
    : isPaid
      ? isCod
        ? "Cash Collected · PAID ✓"
        : "PAID ✓"
      : isCod
        ? "UNPAID · CASH ON DELIVERY DUE"
        : "UNPAID · UPI QR ON DELIVERY DUE";

  function triggerQuickToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2600);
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
      triggerQuickToast("Alerts active — we'll notify you as soon as rider departs!");
    }
  }

  async function handleAddCoolingItem(item: {
    menu_item_id: string;
    name: string;
    offline_price: number;
    other_app_price: number;
    is_veg: boolean;
  }) {
    if (!onAddOrderItem || !canAddInCoolingWindow) {
      triggerQuickToast(
        "2-minute cooling window has ended — items are locked with the kitchen."
      );
      return;
    }
    setAddingItemId(item.menu_item_id);
    try {
      const result = await onAddOrderItem(item);
      if (result === false) {
        triggerQuickToast("2-minute cooling window expired — item not added.");
      } else if (
        result &&
        typeof result === "object" &&
        result.ok === false
      ) {
        triggerQuickToast(
          result.error ?? "2-minute cooling window expired — item not added."
        );
      } else {
        triggerQuickToast(`${item.name} added to your active order!`);
      }
    } finally {
      setAddingItemId(null);
    }
  }

  async function handleConfirmCancelOrder() {
    if (!onCancelOrder || !canCancelInCoolingWindow || cancelling) return;
    setCancelling(true);
    try {
      const result = await onCancelOrder(cancelReason);
      if (result && typeof result === "object" && result.ok === false) {
        triggerQuickToast(
          result.error ?? "Unable to cancel — 2-minute window may have ended."
        );
        return;
      }
      setCancelPanelOpen(false);
      triggerQuickToast("Order cancelled free within 2-min cooling window.");
    } catch (err) {
      triggerQuickToast(
        err instanceof Error
          ? err.message
          : "Unable to cancel — 2-minute window has ended."
      );
    } finally {
      setCancelling(false);
    }
  }

  function handleSpeedUpInKitchen() {
    if (hasSpeedUp || !onAddOrderItem || !isCoolingWindowOpen) return;
    void handleAddCoolingItem({
      menu_item_id: SPEED_UP_MENU_ITEM.id,
      name: SPEED_UP_MENU_ITEM.name,
      offline_price: SPEED_UP_MENU_ITEM.offline_price,
      other_app_price: SPEED_UP_MENU_ITEM.other_app_price,
      is_veg: true,
    });
  }

  async function copyFlexReceipt() {
    if (!currentOrder) return;
    const payLine = isPaid
      ? `Paid: ₹${currentOrder.grand_total}`
      : isCod
        ? `UNPAID — Cash on Delivery Due: ₹${currentOrder.grand_total}`
        : `UNPAID — UPI on Delivery Due: ₹${currentOrder.grand_total}`;
    const text = `⚡ NetBite Savings Flex (${currentOrder.id})\nOrdered from ${currentOrder.restaurant_name} (${currentOrder.zone_label})\n${payLine} (Flat ₹15 fee · ₹0 markup · ₹0 tip)\nSaved ₹${currentOrder.savings} vs other delivery apps!`;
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
          key={currentOrder.id}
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
                    Live Kitchen &amp; Route · Order #{currentOrder.id.slice(0, 8).toUpperCase()}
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
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                      isCancelled
                        ? "border-rose-500/45 bg-rose-500/15 text-rose-300"
                        : isPaid
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                          : "border-amber-400 bg-amber-500/20 text-amber-200"
                    }`}
                  >
                    {paymentBadgeText}
                  </span>
                  {isCoolingWindowOpen ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#B8FF3B]/50 bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                      <Timer className="h-3 w-3 animate-pulse" />
                      2-Min Cooling: {coolingCountdownText} left
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                        isCancelled
                          ? "border-rose-500/45 bg-rose-500/15 text-rose-300"
                          : "border-[#B8FF3B]/35 bg-[#B8FF3B]/10 text-[#B8FF3B]"
                      }`}
                    >
                      <Zap className="h-2.5 w-2.5" />
                      {isCancelled
                        ? "Order Cancelled"
                        : isWaitingAcceptance
                          ? `Est. ~${effectivePrepMins} min prep`
                          : liveStatus === "accepted" || liveStatus === "preparing"
                            ? `Kitchen ETA: ${effectivePrepMins} min`
                            : activeStage.label}
                    </span>
                  )}
                </div>
                <h2 className="mt-1.5 text-2xl font-bold">{currentOrder.restaurant_name}</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Delivering to {currentOrder.delivery_address || currentOrder.zone_label} ·{" "}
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
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="h-full w-full scale-[1.04] object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D0D0D] via-transparent to-black/30" />
                    <span
                      className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[10px] font-bold backdrop-blur-sm ${
                        isCancelled ? "text-rose-300" : "text-[#FF5A1F]"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isCancelled
                            ? "bg-rose-400"
                            : "animate-pulse bg-[#FF5A1F]"
                        }`}
                      />
                      {isCancelled
                        ? "ORDER CANCELLED · STOPPED IN KITCHEN"
                        : isWaitingAcceptance
                          ? "AWAITING KITCHEN ACCEPTANCE"
                          : isReadyOrAfter
                            ? isCoolingWindowOpen
                              ? "KITCHEN READY · 2-MIN COOLING OPEN"
                              : "READY FOR RIDER PICKUP"
                            : "LIVE KITCHEN PREPARING"}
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
                        stroke={
                          isCancelled
                            ? "#F43F5E"
                            : isReadyOrAfter
                              ? "#B8FF3B"
                              : "#FF5A1F"
                        }
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={isCancelled ? 0 : ringOffset}
                        style={{ transition: "stroke-dashoffset 0.8s linear" }}
                      />
                    </svg>
                    <div className="text-center">
                      {isCancelled ? (
                        <>
                          <span className="block font-mono text-xs font-extrabold text-rose-400">
                            VOID
                          </span>
                          <span className="block text-[9px] text-[#A1A1AA]">
                            cancelled
                          </span>
                        </>
                      ) : isWaitingAcceptance ? (
                        <>
                          <span className="block font-mono text-[11px] font-extrabold text-amber-300">
                            WAIT
                          </span>
                          <span className="block font-mono text-xs font-bold text-white">
                            {countdownText}
                          </span>
                          <span className="block text-[8px] text-[#A1A1AA]">
                            est. prep
                          </span>
                        </>
                      ) : isReadyOrAfter ? (
                        <>
                          <span className="block font-mono text-xs font-extrabold text-[#B8FF3B]">
                            {liveStatus === "delivered"
                              ? "DONE ✓"
                              : liveStatus === "picked_up"
                                ? "ON WAY"
                                : "READY"}
                          </span>
                          <span className="block text-[9px] text-[#A1A1AA]">
                            {liveStatus === "ready" ? "for pickup" : "live bike"}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="block font-mono text-lg font-extrabold text-white">
                            {countdownText}
                          </span>
                          <span className="block text-[9px] text-[#A1A1AA]">
                            {remainingSecs === 0 ? "finishing" : "min left"}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4 Kitchen Steps */}
                <div className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3.5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold italic text-white">
                        {isCancelled
                          ? "Order Cancelled · ₹0 Payable"
                          : liveStatus === "delivered"
                            ? "Delivered! Enjoy your meal"
                            : liveStatus === "picked_up"
                              ? "Courier En Route to You!"
                              : liveStatus === "ready"
                                ? isCoolingWindowOpen
                                  ? "Food Ready! 2-Min Cooling Window Open"
                                  : "Food Ready for Rider Pickup"
                                : liveStatus === "preparing"
                                  ? "Chef Preparing Fresh Now!"
                                  : liveStatus === "accepted"
                                    ? `Accepted · Cooking (~${effectivePrepMins} min)`
                                    : "Order Sent · Waiting Kitchen Acceptance"}
                      </h3>
                      <p className="text-[11px] text-[#A1A1AA]">
                        {isCancelled
                          ? currentOrder.cancel_reason ||
                            "Cancelled free during the 2-minute cooling window."
                          : isCoolingWindowOpen
                            ? `2-min Zepto/Blinkit cooling window active (${coolingCountdownText} left) — add missed items or cancel free on the right!`
                            : isWaitingAcceptance
                              ? "Waiting for kitchen confirmation. Your 2-minute modification window has ended."
                              : activeStage.sub}
                      </p>
                    </div>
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
                    <span>DROP: {currentOrder.zone_label.toUpperCase()}</span>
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
                    Syncing with{" "}
                    <span className="font-semibold text-[#B8FF3B]">
                      {currentOrder.restaurant_name}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-white">
                    <MapPin className="h-3.5 w-3.5 text-[#B8FF3B]" />
                    {currentOrder.zone_label}
                  </span>
                </div>
              </div>

              {/* Right: 2-Minute Cooling Window (Add Items + Free Cancel) + Speed-Up + Savings Flex Receipt */}
              <div className="space-y-4 md:col-span-5">
                {isCancelled ? (
                  <div className="rounded-2xl border border-rose-500/45 bg-rose-500/10 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
                        <Ban className="h-4 w-4" />
                        Order Cancelled Free (2-Min Window)
                      </span>
                      <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                        ₹0 Due
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-white">
                      {currentOrder.cancel_reason ||
                        "Cancelled by customer within the 2-minute cooling window."}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-[#A1A1AA]">
                      {isRefunded
                        ? "Online payment refunded automatically (3-5 working days)."
                        : "Cash / UPI-on-delivery voided · No cancellation penalty."}
                    </p>
                    <Link
                      href="/#explore"
                      onClick={onClose}
                      className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-[#B8FF3B] py-2 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105"
                    >
                      Order Again at Counter Rates →
                    </Link>
                  </div>
                ) : canAddInCoolingWindow || canCancelInCoolingWindow ? (
                  <div className="rounded-2xl border-2 border-[#B8FF3B]/55 bg-[#0D0D0D] p-3.5 shadow-[0_0_24px_rgba(184,255,59,0.12)]">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                        <Snowflake className="h-3.5 w-3.5 text-[#B8FF3B]" />
                        2-Min Cooling Window · Edit or Cancel
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-extrabold ${
                          coolingRemainingSecs <= 30
                            ? "bg-[#FF5A1F]/20 text-[#FF5A1F]"
                            : "bg-[#B8FF3B]/20 text-[#B8FF3B]"
                        }`}
                      >
                        <Timer className="h-3 w-3 animate-pulse" />
                        {coolingCountdownText} left
                      </span>
                    </div>

                    <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#262626]">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${
                          coolingRemainingSecs <= 30 ? "bg-[#FF5A1F]" : "bg-[#B8FF3B]"
                        }`}
                        style={{ width: `${coolingPct}%` }}
                      />
                    </div>

                    <p className="mb-2.5 text-[11px] text-[#A1A1AA]">
                      Forgot something? Add drinks, sides, or extras right now with{" "}
                      <span className="font-semibold text-[#B8FF3B]">
                        ₹0 extra delivery/₹15 fee
                      </span>
                      , or cancel free before the timer hits 00:00.
                    </p>

                    {canAddInCoolingWindow && (
                      <div className="grid grid-cols-3 gap-2">
                        {waitQuickAddItems.map((side) => {
                          const existing = currentOrder.items.find(
                            (i) => i.menu_item_id === side.id
                          );
                          const isAdding = addingItemId === side.id;
                          return (
                            <div
                              key={side.id}
                              className="flex flex-col justify-between gap-1.5 rounded-xl border border-[#262626] bg-[#161616] p-2"
                            >
                              <img
                                src={side.img}
                                alt={side.name}
                                className="mx-auto h-11 w-full rounded-lg object-contain"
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
                                  disabled={isAdding}
                                  onClick={() => {
                                    void handleAddCoolingItem({
                                      menu_item_id: side.id,
                                      name: side.name,
                                      offline_price: side.price,
                                      other_app_price: side.otherAppPrice,
                                      is_veg: side.isVeg,
                                    });
                                  }}
                                  className={`rounded-full px-2 py-0.5 text-[9px] font-bold transition active:scale-95 disabled:opacity-60 ${
                                    existing
                                      ? "bg-[#B8FF3B] text-[#0D0D0D]"
                                      : "bg-[#FF5A1F] text-white"
                                  }`}
                                >
                                  {isAdding
                                    ? "..."
                                    : existing
                                      ? `×${existing.quantity} ✓`
                                      : "+ Add"}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {canCancelInCoolingWindow && (
                      <div className="mt-3 border-t border-[#262626] pt-3">
                        {!cancelPanelOpen ? (
                          <button
                            type="button"
                            onClick={() => setCancelPanelOpen(true)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/10 py-2 font-mono text-[11px] font-bold text-rose-300 transition hover:bg-rose-500/20"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Cancel Order Free ({coolingCountdownText} left)
                          </button>
                        ) : (
                          <div className="space-y-2 rounded-xl border border-rose-500/40 bg-[#161616] p-3">
                            <p className="text-[11px] font-bold text-white">
                              Cancel free within cooling window? ({coolingCountdownText} left)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {CANCEL_QUICK_REASONS.map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => setCancelReason(r)}
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                    cancelReason === r
                                      ? "border-[#FF5A1F] bg-[#FF5A1F]/20 text-white"
                                      : "border-[#262626] bg-[#0D0D0D] text-[#A1A1AA] hover:text-white"
                                  }`}
                                >
                                  {r}
                                </button>
                              ))}
                            </div>
                            <div className="flex gap-2 pt-1">
                              <button
                                type="button"
                                disabled={cancelling}
                                onClick={() => void handleConfirmCancelOrder()}
                                className="flex-1 rounded-xl bg-rose-500 py-2 text-[11px] font-bold text-white transition hover:bg-rose-400 disabled:opacity-60"
                              >
                                {cancelling ? "Cancelling..." : "Yes, Cancel Free"}
                              </button>
                              <button
                                type="button"
                                disabled={cancelling}
                                onClick={() => setCancelPanelOpen(false)}
                                className="rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-[11px] font-semibold text-[#A1A1AA] hover:text-white"
                              >
                                Keep Order
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : onAddOrderItem || onCancelOrder ? (
                  <div className="flex items-center gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3.5 py-2.5 text-[11px] text-[#A1A1AA]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[#FF5A1F]" />
                    <span>
                      {["picked_up", "delivered"].includes(liveStatus)
                        ? "2-minute cooling window closed — rider has already picked up this order."
                        : "2-minute cooling window ended (00:00) — order is now locked with kitchen & rider."}
                    </span>
                  </div>
                ) : null}

                {!isCancelled && onAddOrderItem && (isCoolingWindowOpen || hasSpeedUp) && (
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
                          Priority Rider Dispatch
                        </p>
                        <p className="text-[11px] text-[#A1A1AA]">
                          Jump the kitchen &amp; rider queue
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={hasSpeedUp || !isCoolingWindowOpen}
                      onClick={handleSpeedUpInKitchen}
                      className={`shrink-0 rounded-full px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                        hasSpeedUp
                          ? "bg-[#B8FF3B] text-[#0D0D0D]"
                          : "bg-[#FF5A1F] text-white hover:brightness-110 disabled:opacity-50"
                      }`}
                    >
                      {hasSpeedUp ? "Boosted ✓" : "+₹10 Priority"}
                    </button>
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
                    {isCancelled ? "₹0 Charged" : `Saved ₹${currentOrder.savings}`}
                  </p>
                  <p className="text-xs text-[#A1A1AA]">
                    {isCancelled
                      ? `Order voided within 2-min cooling window (${currentOrder.restaurant_name})`
                      : `on ${currentOrder.restaurant_name} vs standard apps (~₹${currentOrder.other_apps_total})`}
                  </p>

                  <div className="mt-4 space-y-1.5 border-y border-dashed border-[#262626] py-3 font-mono text-xs">
                    {currentOrder.items.map((it, idx) => (
                      <div
                        key={`${it.menu_item_id}-${idx}`}
                        className="flex justify-between text-[#A1A1AA]"
                      >
                        <span className="inline-flex min-w-0 items-start gap-1.5 pr-2">
                          <DietBadge isVeg={it.is_veg} size="xs" className="mt-0.5 shrink-0" />
                          <span className="leading-snug">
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
                      <span className="text-[#B8FF3B]">₹{currentOrder.platform_fee}</span>
                    </div>
                    <div className="flex justify-between text-[#A1A1AA]">
                      <span>Direct Bike Dispatch</span>
                      <span className="text-white">₹{currentOrder.delivery_fee}</span>
                    </div>
                    <div className="flex justify-between text-[#B8FF3B]">
                      <span>Markup &amp; Forced Tip</span>
                      <span>₹0</span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 font-mono text-sm font-bold">
                    <span
                      className={
                        isCancelled
                          ? "text-rose-300"
                          : isPaid
                            ? "text-emerald-300"
                            : "text-amber-300"
                      }
                    >
                      {isCancelled
                        ? isRefunded
                          ? "Cancelled · Refunded"
                          : "Cancelled Free · ₹0 Due"
                        : isPaid
                          ? "Paid on NetBite ✓"
                          : isCod
                            ? "UNPAID · Pay Cash on Delivery"
                            : "UNPAID · Pay UPI QR on Delivery"}
                    </span>
                    <span
                      className={
                        isCancelled
                          ? "text-rose-300 line-through"
                          : isPaid
                            ? "text-[#B8FF3B]"
                            : "text-amber-300"
                      }
                    >
                      ₹{currentOrder.grand_total}
                    </span>
                  </div>
                  {!isPaid && !isCancelled && (
                    <div className="mt-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-wide text-amber-200">
                      Bill Status: UNPAID · {isCod ? `Hand ₹${currentOrder.grand_total} cash to delivery rider` : `Scan UPI QR (₹${currentOrder.grand_total}) upon arrival`}
                    </div>
                  )}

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
                        `Hi Priya, please check my order ${currentOrder.id} from ${currentOrder.restaurant_name}.`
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
        invoice={invoiceOpen ? buildInvoiceFromNetBiteOrder(currentOrder) : null}
        onClose={() => setInvoiceOpen(false)}
      />
    </>
  );
}

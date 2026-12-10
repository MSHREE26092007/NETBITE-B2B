"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  Headset,
  MapPin,
  Radio,
  ReceiptText,
  Search,
  Sparkles,
  Store,
  TicketCheck,
  Timer,
} from "lucide-react";
import { InstantInvoiceModal } from "@/components/InstantInvoiceModal";
import { OrderTracker2D } from "@/components/OrderTracker2D";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import { buildInvoiceFromNetBiteOrder, type InvoiceData } from "@/lib/invoice";
import {
  getCoolingWindowRemainingSecs,
  type NetBiteOrder,
} from "@/lib/netbite-data";
import {
  appendWaitItemToOrder,
  cancelNetBiteOrder,
} from "@/lib/snack-builder-data";
import { saveOrderToCustomerHistory } from "@/lib/supabase";
import { subscribeToSupportTickets } from "@/lib/support-tickets";
import {
  CATEGORY_LABELS,
  type SupportTicketRecord,
} from "@/lib/support-ticket-types";
import {
  useCreateNetBiteOrder,
  useCustomerOrderHistory,
} from "@/lib/supabase/netbite-hooks";

const STATUS_STYLES: Record<
  string,
  { label: string; className: string; isActive: boolean }
> = {
  new: {
    label: "Sent to Kitchen",
    className: "border-[#B8FF3B]/45 bg-[#B8FF3B]/15 text-[#B8FF3B]",
    isActive: true,
  },
  accepted: {
    label: "Accepted",
    className: "border-[#B8FF3B]/45 bg-[#B8FF3B]/15 text-[#B8FF3B]",
    isActive: true,
  },
  preparing: {
    label: "Preparing",
    className: "border-[#FF5A1F]/45 bg-[#FF5A1F]/15 text-[#FF5A1F]",
    isActive: true,
  },
  ready: {
    label: "Ready for Pickup",
    className: "border-sky-400/45 bg-sky-500/15 text-sky-300",
    isActive: true,
  },
  picked_up: {
    label: "Courier En Route",
    className: "border-purple-400/45 bg-purple-500/15 text-purple-300",
    isActive: true,
  },
  delivered: {
    label: "Delivered",
    className: "border-[#262626] bg-[#0D0D0D] text-[#A1A1AA]",
    isActive: false,
  },
  cancelled: {
    label: "Cancelled",
    className: "border-rose-500/45 bg-rose-500/15 text-rose-300",
    isActive: false,
  },
};

export default function OrderHistoryPage() {
  const { orders, loading, userEmail, refresh } = useCustomerOrderHistory();
  const { syncWaitItem, cancelActiveOrder } = useCreateNetBiteOrder();
  const [filterMode, setFilterMode] = useState<
    "all" | "active" | "delivered" | "cancelled"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeTrackerOrder, setActiveTrackerOrder] =
    useState<NetBiteOrder | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceData | null>(null);
  const [supportTickets, setSupportTickets] = useState<SupportTicketRecord[]>(
    []
  );
  const { openCallModal } = useVoiceAgent();

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return subscribeToSupportTickets(setSupportTickets);
  }, []);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const live = o.live_status ?? "new";
      const isCancelled = live === "cancelled" || o.status === "CANCELLED";
      const isDelivered = !isCancelled && (live === "delivered" || o.status === "DELIVERED");
      if (filterMode === "active" && (isDelivered || isCancelled)) return false;
      if (filterMode === "delivered" && !isDelivered) return false;
      if (filterMode === "cancelled" && !isCancelled) return false;
      if (q) {
        const hay = [
          o.id,
          o.restaurant_name,
          o.zone_label,
          o.delivery_address ?? "",
          ...o.items.map((it) => it.name),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, filterMode, searchQuery]);

  const totalSaved = useMemo(
    () =>
      orders
        .filter((o) => o.live_status !== "cancelled" && o.status !== "CANCELLED")
        .reduce((s, o) => s + Number(o.savings ?? 0), 0),
    [orders]
  );

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-white">
      {/* Sticky Dark Glassmorphic Header */}
      <header className="sticky top-0 z-40 border-b border-[#262626] bg-[#0D0D0D]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to NetBite
            </Link>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-base font-bold tracking-tight">
                Net<span className="text-[#B8FF3B]">Bite</span>
              </span>
              <span className="rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#B8FF3B]">
                Order History &amp; Invoices
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-[#262626] bg-[#161616] px-3 py-1.5 font-mono text-[11px] text-[#A1A1AA] sm:inline-flex">
              {userEmail ? `Synced: ${userEmail}` : "Saved on this device"}
            </span>
            <button
              type="button"
              onClick={() => openCallModal()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B8FF3B]/45 bg-[#161616] px-3 py-1.5 text-xs font-bold text-[#B8FF3B] transition hover:bg-[#B8FF3B]/15"
            >
              <Headset className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Call Support</span>
            </button>
            <Link
              href="/#explore"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B] px-3.5 py-1.5 text-xs font-bold text-[#0D0D0D] hover:brightness-105"
            >
              Order Food
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {/* Hero Summary Strip */}
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8FF3B]/35 bg-[#B8FF3B]/10 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#B8FF3B]">
              <ReceiptText className="h-3.5 w-3.5" />
              Live History &amp; Instant Counter Invoices
            </span>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Your NetBite Orders.{" "}
              <span className="text-[#B8FF3B]">Zero Hidden Markups.</span>
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#A1A1AA]">
              Every order is saved automatically with exact dine-in counter rates
              and instant printable PDF/HTML invoices.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-[#262626] bg-[#161616] px-4 py-3 font-mono text-xs">
              <div className="text-[#A1A1AA]">TOTAL ORDERS</div>
              <div className="mt-0.5 text-lg font-bold text-white">
                {orders.length}
              </div>
            </div>
            <div className="rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/10 px-4 py-3 font-mono text-xs">
              <div className="text-[#B8FF3B]">LIFETIME SAVED</div>
              <div className="mt-0.5 text-lg font-bold text-[#B8FF3B]">
                ₹{totalSaved.toLocaleString("en-IN")}
              </div>
            </div>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search restaurant, dish, locality, or order ID…"
              className="w-full rounded-2xl border border-[#262626] bg-[#161616] py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
            />
          </div>

          <div className="inline-flex rounded-2xl border border-[#262626] bg-[#161616] p-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "active", label: "Active" },
                { id: "delivered", label: "Delivered" },
                { id: "cancelled", label: "Cancelled" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  filterMode === tab.id
                    ? "bg-[#B8FF3B] text-[#0D0D0D]"
                    : "text-[#A1A1AA] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Orders Feed */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((k) => (
              <div
                key={k}
                className="h-44 animate-pulse rounded-3xl border border-[#262626] bg-[#161616]"
              />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#262626] bg-[#161616] p-12 text-center">
            <Store className="mx-auto h-10 w-10 text-[#FF5A1F]" />
            <h2 className="mt-4 text-xl font-bold text-white">
              {orders.length === 0
                ? "No NetBite Orders Yet"
                : "No orders match your filter"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[#A1A1AA]">
              {orders.length === 0
                ? "Place an order from any Chennai kitchen at exact counter rates — your history and instant printable invoice will appear right here."
                : "Try clearing the search query or switching tabs."}
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-6 py-3 text-xs font-bold text-[#0D0D0D] hover:brightness-105"
            >
              <Sparkles className="h-4 w-4" />
              Browse Menu-Rate Kitchens
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredOrders.map((order) => {
              const isCancelled =
                order.live_status === "cancelled" || order.status === "CANCELLED";
              const liveKey = isCancelled ? "cancelled" : (order.live_status ?? "new");
              const st = STATUS_STYLES[liveKey] ?? STATUS_STYLES.new;
              const invoice = buildInvoiceFromNetBiteOrder(order);
              const dateLabel = new Date(order.created_at).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              });
              const coolingSecs = isCancelled
                ? 0
                : ["picked_up", "delivered"].includes(liveKey)
                  ? 0
                  : getCoolingWindowRemainingSecs(order.created_at, nowMs);
              const coolingLabel = `${String(Math.floor(coolingSecs / 60)).padStart(
                2,
                "0"
              )}:${String(coolingSecs % 60).padStart(2, "0")}`;

              return (
                <article
                  key={order.id}
                  className={`rounded-3xl border bg-[#161616] p-5 transition sm:p-6 ${
                    isCancelled
                      ? "border-rose-500/35"
                      : "border-[#262626] hover:border-[#B8FF3B]/45"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#262626] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#B8FF3B]">
                          #{order.id.slice(0, 8).toUpperCase()}
                        </span>
                        <span className="rounded-md border border-[#262626] bg-[#0D0D0D] px-2 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                          {invoice.invoiceNumber}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${st.className}`}
                        >
                          {st.isActive ? (
                            <Radio className="h-2.5 w-2.5 animate-pulse" />
                          ) : isCancelled ? (
                            <Ban className="h-2.5 w-2.5" />
                          ) : (
                            <CheckCircle2 className="h-2.5 w-2.5" />
                          )}
                          {st.label}
                        </span>
                        {coolingSecs > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#B8FF3B]/45 bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                            <Timer className="h-2.5 w-2.5 animate-pulse" />
                            2-Min Cooling: {coolingLabel} left
                          </span>
                        )}
                      </div>

                      <h2 className="mt-2 text-lg font-bold text-white sm:text-xl">
                        {order.restaurant_name}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#A1A1AA]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {dateLabel}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[#FF5A1F]" />
                          {order.delivery_address || order.zone_label}
                        </span>
                      </div>
                    </div>

                    <div className="text-left font-mono sm:text-right">
                      <div className="text-xl font-bold text-[#B8FF3B]">
                        ₹{order.grand_total}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA]">
                        {order.payment_method === "cod"
                          ? "Cash on Delivery"
                          : order.payment_method === "razorpay"
                            ? "Online (Razorpay)"
                            : "UPI QR on Delivery"}
                        {" · "}
                        <span
                          className={
                            isCancelled
                              ? "font-bold text-rose-300"
                              : order.payment_status === "paid"
                                ? "font-bold text-emerald-400"
                                : "font-bold text-amber-300"
                          }
                        >
                          {isCancelled
                            ? order.payment_status === "refunded"
                              ? "Refunded ✓"
                              : "Voided Free (₹0 due)"
                            : order.payment_status === "paid"
                              ? "Paid ✓"
                              : "Payment Pending"}
                        </span>
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isCancelled
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-[#B8FF3B]/15 text-[#B8FF3B]"
                        }`}
                      >
                        {isCancelled
                          ? "Cancelled in Cooling Window"
                          : `Saved ₹${order.savings}`}
                      </span>
                    </div>
                  </div>

                  {/* Items & Breakdown */}
                  <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div className="space-y-1 font-mono text-xs text-[#A1A1AA]">
                      {order.items.map((it, idx) => (
                        <div key={`${it.menu_item_id}-${idx}`} className="text-white">
                          {it.quantity}× {it.name}{" "}
                          <span className="text-[#A1A1AA]">
                            (₹{it.offline_price * it.quantity})
                          </span>
                        </div>
                      ))}
                      <div className="pt-1 text-[11px] text-[#A1A1AA]">
                        Counter Items ₹{order.item_total} · Flat Fee ₹
                        {order.platform_fee} · Bike Dispatch ₹{order.delivery_fee} ·
                        Markup ₹0
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTrackerOrder(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#0D0D0D] px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#B8FF3B]"
                      >
                        <Radio className="h-3.5 w-3.5 text-[#FF5A1F]" />
                        {coolingSecs > 0 ? `Add / Cancel (${coolingLabel})` : "Track Live"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveInvoice(invoice)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#B8FF3B] px-4 py-2.5 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)] transition hover:brightness-105"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Instant Invoice
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openCallModal(
                            `Hi Priya, I need help with my order ${order.id} from ${order.restaurant_name}.`
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF5A1F]/40 bg-[#FF5A1F]/10 px-3.5 py-2.5 text-xs font-bold text-[#FF5A1F] transition hover:bg-[#FF5A1F]/20"
                      >
                        <Headset className="h-3.5 w-3.5" />
                        Get Help
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {supportTickets.length > 0 && (
          <section className="mt-10 rounded-3xl border border-[#262626] bg-[#161616] p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                  <TicketCheck className="h-5 w-5 text-[#FF5A1F]" />
                  Voice Support &amp; Callback Tickets
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Issues and callback requests logged via NetBite Voice Support.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCallModal()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8FF3B]/45 bg-[#B8FF3B]/10 px-3 py-1.5 text-xs font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/20"
              >
                <Headset className="h-3.5 w-3.5" />
                Call Priya
              </button>
            </div>

            <div className="space-y-3">
              {supportTickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#FF5A1F]">
                        {t.ticket_code}
                      </span>
                      <span className="rounded-full border border-[#262626] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                        {CATEGORY_LABELS[t.category] ?? t.category}
                      </span>
                      {t.order_id && (
                        <span className="font-mono text-[10px] text-[#A1A1AA]">
                          Order {t.order_id}
                        </span>
                      )}
                    </div>
                    <span className="rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#B8FF3B]">
                      {t.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-white">{t.summary}</p>
                  <p className="mt-1 font-mono text-[10px] text-[#A1A1AA]">
                    Resolution: {t.preferred_resolution.toUpperCase()} ·{" "}
                    {new Date(t.created_at).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <OrderTracker2D
        order={activeTrackerOrder}
        onClose={() => setActiveTrackerOrder(null)}
        onAddOrderItem={async (item) => {
          if (!activeTrackerOrder) return { ok: false, error: "No active order." };
          const previous = activeTrackerOrder;
          const updated = appendWaitItemToOrder(activeTrackerOrder, item);
          saveOrderToCustomerHistory(updated);
          setActiveTrackerOrder(updated);
          const res = await syncWaitItem(activeTrackerOrder.id, item.menu_item_id);
          if (!res.ok) {
            saveOrderToCustomerHistory(previous);
            setActiveTrackerOrder(previous);
          } else {
            void refresh();
          }
          return res;
        }}
        onCancelOrder={async (reason) => {
          if (!activeTrackerOrder) return { ok: false, error: "No active order." };
          try {
            await cancelActiveOrder(activeTrackerOrder.id, reason);
            const cancelledOrder = cancelNetBiteOrder(activeTrackerOrder, reason);
            saveOrderToCustomerHistory(cancelledOrder);
            setActiveTrackerOrder(cancelledOrder);
            void refresh();
            return { ok: true };
          } catch (err) {
            return {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : "Unable to cancel order within cooling window.",
            };
          }
        }}
        onSwitchPrepMode={(nextMode) => {
          if (!activeTrackerOrder) return;
          const updated: NetBiteOrder = {
            ...activeTrackerOrder,
            prep_mode: nextMode,
            prep_mins: nextMode === "instant" ? 0 : 5,
          };
          saveOrderToCustomerHistory(updated);
          setActiveTrackerOrder(updated);
        }}
      />

      <InstantInvoiceModal
        invoice={activeInvoice}
        onClose={() => setActiveInvoice(null)}
      />
    </div>
  );
}

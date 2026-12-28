"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Bike,
  Database,
  ExternalLink,
  Headset,
  IndianRupee,
  KeyRound,
  Lock,
  LogOut,
  Power,
  RefreshCw,
  ShieldAlert,
  Store,
  TrendingDown,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase";
import { SupabaseAuthCard } from "@/components/SupabaseAuthCard";
import type {
  AdminOrderRow,
  AdminOverviewPayload,
  AdminOverviewStats,
  AdminRestaurantRow,
  AdminSupportTicketRow,
} from "@/lib/admin-data";
import { formatINR } from "@/lib/utils";

interface AdminAuthStatus {
  authorized: boolean;
  configured: boolean;
  hasEmailAllowlist: boolean;
  hasPasscode: boolean;
  userEmail: string | null;
}

import { nextStatus as NEXT_STATUS, paymentLabel, refreshWhileVisible, type KitchenStatus } from "../../../shared/order-flow";

const CUSTOMER_URL =
  process.env.NEXT_PUBLIC_CUSTOMER_URL ?? "http://localhost:3000";
const VENDOR_URL =
  process.env.NEXT_PUBLIC_VENDOR_URL ?? "http://localhost:3002";

export default function AdminHomePage() {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [passcode, setPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/auth", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as AdminAuthStatus;
      setAuthStatus(data);
    } catch {
      setAuthStatus({
        authorized: false,
        configured: false,
        hasEmailAllowlist: false,
        hasPasscode: false,
        userEmail: null,
      });
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const currentRequest = useRef<AbortController | null>(null);
  const [syncError, setSyncError] = useState(false);
  const load = useCallback(async (quiet = false) => {
    if (!authStatus?.authorized) return;
    if (quiet && currentRequest.current) return;
    currentRequest.current?.abort();
    const controller = new AbortController();
    currentRequest.current = controller;
    if (!quiet) setRefreshing(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store", signal: controller.signal });
      if (res.status === 401 || res.status === 403) {
        await checkAuth();
        return;
      }
      if (!res.ok) throw new Error("Could not load orders");
      const data = (await res.json()) as AdminOverviewPayload;
      if (controller.signal.aborted) return;
      setSyncError(false);
      setOverview(data);
    } catch {
      if (!controller.signal.aborted) setSyncError(true);
    } finally {
      if (currentRequest.current === controller) {
        currentRequest.current = null;
        setRefreshing(false);
      }
    }
  }, [authStatus?.authorized, checkAuth]);

  useEffect(() => {
    if (!authStatus?.authorized) return;
    void load();
    const stop = refreshWhileVisible(() => void load(true), 5000);
    return () => {
      stop();
      currentRequest.current?.abort();
    };
  }, [authStatus?.authorized, load]);

  async function handlePasscodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!passcode.trim() || unlocking) return;
    setAuthError(null);
    setUnlocking(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as {
        authorized?: boolean;
        error?: string;
      };
      if (!res.ok || !data.authorized) {
        setAuthError(data.error ?? "Invalid owner passcode.");
        return;
      }
      setPasscode("");
      await checkAuth();
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLockAdmin() {
    currentRequest.current?.abort();
    await Promise.all([
      fetch("/api/admin/auth", { method: "DELETE" }),
      createSupabaseBrowserClient()?.auth.signOut({ scope: "local" }),
    ]);
    setOverview(null);
    setActionMessage(null);
    await checkAuth();
  }

  async function handleRestaurantToggle(
    restaurant: AdminRestaurantRow,
    field: "is_verified" | "is_open"
  ) {
    setBusyId(restaurant.id);
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/restaurants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: restaurant.id,
          [field]: !restaurant[field],
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMessage(data.error ?? "Failed to update shop status.");
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleOrderAdvance(order: AdminOrderRow) {
    const nextStatus = NEXT_STATUS[order.status as KitchenStatus];
    if (!nextStatus) return;
    setBusyId(order.id);
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMessage(data.error ?? "Failed to update order status.");
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleTicketStatus(
    ticket: AdminSupportTicketRow,
    nextStatus: "open" | "in_progress" | "resolved"
  ) {
    setBusyId(ticket.id);
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/support-tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ticket.id, status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionMessage(data.error ?? "Failed to update support ticket.");
        return;
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  if (!authStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0D0D0D] font-mono text-xs text-[#A1A1AA]">
        Verifying owner session…
      </div>
    );
  }

  if (!authStatus.authorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0D0D0D] px-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-[#262626] bg-[#161616] p-6 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A1F]/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F]">
              <Lock className="h-3 w-3" /> Private Owner Console
            </span>
            <span className="font-mono text-[10px] uppercase text-[#A1A1AA]">
              NetBite Admin
            </span>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight">
            Owner Access Only
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
            Standalone private administration console. Separate from the NetBite
            customer site and vendor kitchen portal.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-400 bg-rose-950/90 p-3 text-xs text-rose-100"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{authError}</span>
            </div>
          )}

          {authStatus.userEmail && authStatus.hasEmailAllowlist && (
            <div className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              Signed in as <span className="font-mono">{authStatus.userEmail}</span>,
              which is not on the owner allowlist.
            </div>
          )}

          {authStatus.hasPasscode && (
            <form onSubmit={handlePasscodeSubmit} className="mt-5 space-y-2.5">
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#B8FF3B]" />
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter owner passcode"
                  className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-10 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                />
              </div>
              <button
                type="submit"
                disabled={unlocking}
                className="w-full rounded-2xl bg-[#B8FF3B] py-3 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)] transition hover:brightness-105 disabled:opacity-60"
              >
                {unlocking ? "Verifying…" : "Unlock Owner Console"}
              </button>
            </form>
          )}

          {authStatus.hasEmailAllowlist && (
            <div className="mt-5">
              <SupabaseAuthCard
                redirectPath="/"
                emailPlaceholder="owner@gmail.com"
                onAuthenticated={() => void checkAuth()}
              />
            </div>
          )}

          {!authStatus.configured && (
            <div className="mt-5 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4 font-mono text-[11px] leading-relaxed text-[#A1A1AA]">
              Admin lock is active (fail-closed). Set{" "}
              <span className="text-[#B8FF3B]">ADMIN_PASSCODE</span> or{" "}
              <span className="text-[#B8FF3B]">ADMIN_EMAILS</span> in{" "}
              <span className="text-white">the admin deployment environment</span> and
              restart the admin server.
            </div>
          )}
        </div>
      </div>
    );
  }

  const stats: AdminOverviewStats = overview?.stats ?? {
    gmv: 0,
    platformFees: 0,
    savings: 0,
    orderCount: 0,
    activeDeliveries: 0,
    deliveredCount: 0,
    restaurantCount: 0,
    openRestaurantCount: 0,
    verifiedRestaurantCount: 0,
    menuItemCount: 0,
    openSupportTickets: 0,
  };
  const restaurants = overview?.restaurants ?? [];
  const orders = overview?.orders ?? [];
  const supportTickets = overview?.supportTickets ?? [];
  const canWrite = overview?.rlsMode === "service_role";

  return (
    <div className="min-h-screen bg-[#0D0D0D] px-4 py-8 text-white">
      <div className="mx-auto max-w-4xl space-y-5">
        <section className="flex flex-wrap items-start justify-between gap-3 rounded-3xl border border-[#262626] bg-[#161616] p-5 text-white">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#B8FF3B]">
                Private Owner Console · {authStatus.userEmail}
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  canWrite
                    ? "border-[#B8FF3B]/40 bg-[#B8FF3B]/15 text-[#B8FF3B]"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                }`}
              >
                <Database className="h-3 w-3" />
                {canWrite ? "Supabase Service Role" : "Supabase Live · Public RLS"}
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold">NetBite Control</h1>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Live Supabase operations: partnered shops, menu coverage, GMV, and
              order pipeline.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={CUSTOMER_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs font-semibold text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
            >
              Customer Site
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={VENDOR_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs font-semibold text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
            >
              Vendor Portal
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => void load()}
              disabled={refreshing}
              className="inline-flex items-center gap-1 rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs font-semibold text-white hover:border-[#B8FF3B] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleLockAdmin()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs font-semibold text-rose-300 hover:border-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              Lock
            </button>
          </div>
        </section>

        {overview?.error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 p-3.5 text-xs text-rose-200">
            Supabase query error: {overview.error}
          </div>
        )}

        {!canWrite && overview?.supabaseConfigured && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
            <p className="font-bold text-amber-300">
              Live Supabase Connected (Public RLS Read Mode)
            </p>
            <p className="mt-1 text-amber-100/85">
              Showing only public shops. Add{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[11px] text-[#B8FF3B]">
                SUPABASE_SERVICE_ROLE_KEY
              </code>{" "}
              to{" "}
              <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[11px] text-white">
                the admin deployment environment
              </code>{" "}
              and restart the admin server to view offline shops, signed-in
              customer orders, and toggle Verify / Pause across vendor accounts.
            </p>
          </div>
        )}

        {syncError && <p role="alert">Dashboard updates interrupted. Retrying automatically…</p>}
        {actionMessage && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/70 p-3.5 text-xs text-rose-200">
            {actionMessage}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            icon={<IndianRupee className="h-4 w-4" />}
            label="Platform GMV"
            value={formatINR(stats.gmv)}
            sub={`${stats.orderCount} orders · ₹${stats.platformFees} fees`}
          />
          <StatCard
            icon={<TrendingDown className="h-4 w-4" />}
            label="Customer savings"
            value={formatINR(stats.savings)}
            sub="0% menu markup kept"
            highlight
          />
          <StatCard
            icon={<Bike className="h-4 w-4" />}
            label="Active orders"
            value={String(stats.activeDeliveries)}
            sub={`${stats.deliveredCount} delivered`}
          />
          <StatCard
            icon={<Store className="h-4 w-4" />}
            label="Partnered shops"
            value={String(stats.restaurantCount)}
            sub={`${stats.openRestaurantCount} open · ${stats.verifiedRestaurantCount} verified · ${stats.menuItemCount} dishes`}
          />
        </div>

        <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">
                Partnered shops (Supabase live)
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Shops published via Vendor Onboarding appear here automatically.
              </p>
            </div>
            <a
              href={`${VENDOR_URL}/onboarding`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B8FF3B] px-3.5 py-2 text-xs font-bold text-[#0D0D0D] hover:brightness-105"
            >
              Onboard in Vendor Portal
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          {restaurants.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#262626] bg-[#0D0D0D] p-5 text-xs text-[#A1A1AA]">
              No shops found in Supabase yet. Once a shop owner publishes in the
              Vendor Portal (port 3002), it appears here live.
            </p>
          ) : (
            <div className="space-y-2.5">
              {restaurants.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        {r.name}
                      </span>
                      <span className="rounded-md bg-[#FF5A1F]/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#FF5A1F]">
                        {r.cuisine}
                      </span>
                      {r.is_verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FF3B]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                          <BadgeCheck className="h-3 w-3" /> Verified
                        </span>
                      ) : (
                        <span className="rounded-full border border-[#262626] px-2 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                          Unverified
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                          r.is_open
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {r.is_open ? "Online" : "Paused"}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#A1A1AA]">
                      {r.area}, Chennai · UPI: {r.upi_id} · FSSAI:{" "}
                      {r.fssai_number ?? "—"} · {r.availableMenuCount}/
                      {r.menuCount} dishes active · {r.orderCount} orders
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={!canWrite || busyId === r.id}
                      onClick={() => void handleRestaurantToggle(r, "is_verified")}
                      title={
                        canWrite
                          ? "Toggle verification badge"
                          : "Requires SUPABASE_SERVICE_ROLE_KEY"
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#B8FF3B] disabled:opacity-50"
                    >
                      <BadgeCheck className="h-3.5 w-3.5 text-[#B8FF3B]" />
                      {r.is_verified ? "Unverify" : "Verify"}
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || busyId === r.id}
                      onClick={() => void handleRestaurantToggle(r, "is_open")}
                      title={
                        canWrite
                          ? "Pause or reopen shop"
                          : "Requires SUPABASE_SERVICE_ROLE_KEY"
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#FF5A1F] disabled:opacity-50"
                    >
                      <Power className="h-3.5 w-3.5 text-[#FF5A1F]" />
                      {r.is_open ? "Pause" : "Open"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
          <h2 className="mb-3 text-lg font-bold">Live order pipeline</h2>
          {orders.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#262626] bg-[#0D0D0D] p-5 text-xs text-[#A1A1AA]">
              No orders recorded in Supabase yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {orders.map((o) => {
                const nextStatus = NEXT_STATUS[o.status as KitchenStatus];
                return (
                  <div
                    key={o.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#B8FF3B]">
                          #{o.id.slice(0, 8)}
                        </span>
                        <span className="text-sm font-semibold text-white">
                          {o.restaurant_name} ({o.restaurant_area})
                        </span>
                        <span className="rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#B8FF3B]">
                          {o.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#A1A1AA]">
                        {o.customer_name} · {o.customer_phone} ·{" "}
                        {o.delivery_address}
                      </p>
                      <p className="font-mono text-[11px] text-[#A1A1AA]">
                        {o.items
                          .map((it) => `${it.quantity}× ${it.name}`)
                          .join(", ") || "Order items"}{" "}
                        · Total {formatINR(o.grand_total)} (Food{" "}
                        {formatINR(o.food_total)} + ₹{o.platform_fee} fee + {formatINR(o.delivery_fee)} delivery)
                        <span className="block text-white">{paymentLabel(o.payment_method, o.payment_status)}</span>
                      </p>
                    </div>

                    {nextStatus && (
                      <button
                        type="button"
                        disabled={!canWrite || busyId === o.id}
                        onClick={() => void handleOrderAdvance(o)}
                        title={
                          canWrite
                            ? `Advance order to ${nextStatus}`
                            : "Requires SUPABASE_SERVICE_ROLE_KEY"
                        }
                        className="shrink-0 rounded-xl border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#B8FF3B] disabled:opacity-50"
                      >
                        Mark {nextStatus}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Headset className="h-4 w-4 text-[#FF5A1F]" />
                Voice Support &amp; Callback Queue
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Complaints, refund requests, and callbacks logged by the AI voice agent.
              </p>
            </div>
            <span className="rounded-full border border-[#262626] bg-[#0D0D0D] px-3 py-1 font-mono text-[11px] text-[#B8FF3B]">
              {stats.openSupportTickets} open
            </span>
          </div>

          {!canWrite ? (
            <p className="rounded-2xl border border-dashed border-[#262626] bg-[#0D0D0D] p-5 text-xs text-[#A1A1AA]">
              Support tickets contain customer phone numbers and require{" "}
              <code className="font-mono text-white">SUPABASE_SERVICE_ROLE_KEY</code>{" "}
              in <code className="font-mono text-white">the admin deployment environment</code>{" "}
              to view and resolve.
            </p>
          ) : supportTickets.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#262626] bg-[#0D0D0D] p-5 text-xs text-[#A1A1AA]">
              No voice support or callback tickets logged yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {supportTickets.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#FF5A1F]">
                        {t.ticket_code}
                      </span>
                      <span className="rounded-md bg-[#262626] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                        {t.category.replace(/_/g, " ")}
                      </span>
                      <span className="rounded-md bg-[#B8FF3B]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#B8FF3B]">
                        {t.preferred_resolution}
                      </span>
                      {t.priority === "urgent" && (
                        <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-300">
                          Urgent
                        </span>
                      )}
                      <span className="rounded-full border border-[#262626] px-2 py-0.5 font-mono text-[10px] uppercase text-[#A1A1AA]">
                        {t.status} · {t.language}
                      </span>
                    </div>
                    <p className="text-xs text-white">{t.summary}</p>
                    <p className="font-mono text-[11px] text-[#A1A1AA]">
                      {t.customer_name} · {t.customer_phone}
                      {t.order_id ? ` · Order ${t.order_id}` : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {t.status === "open" && (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => void handleTicketStatus(t, "in_progress")}
                        className="rounded-xl border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#B8FF3B] disabled:opacity-50"
                      >
                        Start Review
                      </button>
                    )}
                    {t.status !== "resolved" ? (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => void handleTicketStatus(t, "resolved")}
                        className="rounded-xl bg-[#B8FF3B] px-3 py-1.5 text-xs font-bold text-[#0D0D0D] hover:brightness-105 disabled:opacity-50"
                      >
                        Resolve
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => void handleTicketStatus(t, "open")}
                        className="rounded-xl border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-[#A1A1AA] hover:border-[#FF5A1F] hover:text-white disabled:opacity-50"
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={
        highlight
          ? "rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/10 p-3.5"
          : "rounded-2xl border border-[#262626] bg-[#161616] p-3.5"
      }
    >
      <div
        className={
          highlight
            ? "mb-1 flex items-center gap-1.5 text-[#B8FF3B]"
            : "mb-1 flex items-center gap-1.5 text-[#A1A1AA]"
        }
      >
        {icon}
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wide">
          {label}
        </span>
      </div>
      <p className="font-mono text-xl font-bold text-white">{value}</p>
      {sub && (
        <p className="mt-0.5 font-mono text-[10px] text-[#A1A1AA]">{sub}</p>
      )}
    </div>
  );
}

"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  ExternalLink,
  FileText,
  Lock,
  LogOut,
  MapPin,
  PackageCheck,
  Phone,
  Plus,
  Power,
  Radio,
  Store,
  Truck,
  Utensils,
  Volume2,
  VolumeX,
} from "lucide-react";
import { InstantInvoiceModal } from "@/components/InstantInvoiceModal";
import { SupabaseAuthCard } from "@/components/SupabaseAuthCard";
import { buildInvoiceFromDbOrder, type InvoiceData } from "@/lib/invoice";
import {
  addPartnerMenuItem,
  createSupabaseBrowserClient,
  type DbMenuItem,
  type DbOrder,
  type DbRestaurant,
  fetchPartnerDashboardData,
  getPartnerUser,
  insertOrder,
  isSupabaseConfigured,
  markOrderPaymentCollected,
  type PartnerOrderStatus,
  signOutPartner,
  subscribeToRestaurantOrders,
  toggleMenuItemAvailability,
  toggleRestaurantOpen,
  updateOrderStatus,
} from "@/lib/supabase";

const STATUS_BADGE: Record<
  PartnerOrderStatus,
  { label: string; badgeClass: string }
> = {
  new: {
    label: "NEW ORDER",
    badgeClass: "bg-[#B8FF3B] text-[#0D0D0D]",
  },
  accepted: {
    label: "ACCEPTED",
    badgeClass: "bg-[#B8FF3B]/20 text-[#B8FF3B] border border-[#B8FF3B]/40",
  },
  preparing: {
    label: "PREPARING",
    badgeClass: "bg-[#FF5A1F]/20 text-[#FF5A1F] border border-[#FF5A1F]/40",
  },
  ready: {
    label: "READY FOR PICKUP",
    badgeClass: "bg-sky-500/20 text-sky-300 border border-sky-400/40",
  },
  picked_up: {
    label: "RIDER PICKED UP",
    badgeClass: "bg-purple-500/20 text-purple-300 border border-purple-400/40",
  },
  delivered: {
    label: "DELIVERED",
    badgeClass: "bg-[#262626] text-[#A1A1AA]",
  },
  cancelled: {
    label: "CANCELLED BY CUSTOMER",
    badgeClass: "bg-rose-500/20 text-rose-300 border border-rose-500/40",
  },
};

function formatRelativeTime(iso: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export default function PartnerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0D0D0D] font-mono text-xs text-[#A1A1AA]">
          Loading NetBite Kitchen Dashboard…
        </div>
      }
    >
      <PartnerDashboardInner />
    </Suspense>
  );
}

function PartnerDashboardInner() {
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("restaurantId");

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [authUserEmail, setAuthUserEmail] = useState<string | null>(null);
  const [demoLocked, setDemoLocked] = useState(false);

  const [restaurants, setRestaurants] = useState<DbRestaurant[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(
    requestedId
  );
  const [activeRestaurant, setActiveRestaurant] = useState<DbRestaurant | null>(
    null
  );
  const [menuItems, setMenuItems] = useState<DbMenuItem[]>([]);
  const [orders, setOrders] = useState<DbOrder[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [realtimeState, setRealtimeState] = useState<
    "CONNECTING" | "SUBSCRIBED" | "SANDBOX" | "ERROR"
  >("CONNECTING");
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceData | null>(null);

  // Sound chime state
  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundEnabledRef = useRef(true);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Quick add dish state
  const [newDishName, setNewDishName] = useState("");
  const [newDishCat, setNewDishCat] = useState("Mains");
  const [newDishPrice, setNewDishPrice] = useState("");
  const [newDishVeg, setNewDishVeg] = useState(true);
  const [addingDish, setAddingDish] = useState(false);

  // Relative clock tick for crisp order age timestamps
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 10000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!requestedId) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setSelectedRestaurantId(requestedId);
    });
    return () => {
      cancelled = true;
    };
  }, [requestedId]);

  const playKitchenChime = useCallback(() => {
    if (!soundEnabledRef.current) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return;
      audioCtxRef.current ??= new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }

      const now = ctx.currentTime;
      // Crisp two-tone kitchen order bell (A5 -> E6)
      const freqs = [880, 1318.5];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.36);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.38);
      });
    } catch {
      // Browser audio autoplay blocked until first interaction
    }
  }, []);

  // Auth Session Check + Listener
  useEffect(() => {
    let cancelled = false;
    const configured = isSupabaseConfigured();
    queueMicrotask(() => {
      if (cancelled) return;
      setSupabaseConfigured(configured);
      if (!configured) {
        setCheckingAuth(false);
      }
    });

    if (!configured) {
      return () => {
        cancelled = true;
      };
    }

    void getPartnerUser().then(({ user }) => {
      if (cancelled) return;
      setAuthUserEmail(user?.email ?? user?.phone ?? null);
      setCheckingAuth(false);
    });

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return () => {
        cancelled = true;
      };
    }
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      const u = session?.user;
      setAuthUserEmail(u?.email ?? u?.phone ?? null);
      setCheckingAuth(false);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const isAuthenticated = supabaseConfigured ? Boolean(authUserEmail) : !demoLocked;

  const loadDashboard = useCallback(async () => {
    if (!isAuthenticated) {
      setLoadingData(false);
      return;
    }
    setLoadingData(true);
    setActionError(null);
    try {
      const data = await fetchPartnerDashboardData(selectedRestaurantId);
      setRestaurants(data.restaurants);
      setActiveRestaurant(data.activeRestaurant);
      setMenuItems(data.menuItems);
      setOrders(data.orders);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to load kitchen dashboard."
      );
    } finally {
      setLoadingData(false);
    }
  }, [isAuthenticated, selectedRestaurantId]);

  useEffect(() => {
    if (checkingAuth) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void loadDashboard();
    });
    return () => {
      cancelled = true;
    };
  }, [checkingAuth, loadDashboard]);

  // Supabase Realtime Subscription on `orders` filtered by `restaurant_id`
  useEffect(() => {
    const restId = activeRestaurant?.id;
    if (!isAuthenticated || !restId) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setRealtimeState("CONNECTING");
    });
    const unsubscribe = subscribeToRestaurantOrders(restId, {
      onConnectionChange: (state) => setRealtimeState(state),
      onNewOrder: (incoming) => {
        setOrders((prev) => {
          if (prev.some((o) => o.id === incoming.id)) {
            return prev.map((o) => (o.id === incoming.id ? incoming : o));
          }
          return [incoming, ...prev];
        });
        playKitchenChime();
      },
      onOrderUpdated: (updated) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === updated.id ? updated : o))
        );
      },
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeRestaurant?.id, isAuthenticated, playKitchenChime]);

  async function handleToggleOpen() {
    if (!activeRestaurant) return;
    const next = !activeRestaurant.is_open;
    setTogglingOpen(true);
    setActiveRestaurant({ ...activeRestaurant, is_open: next });
    try {
      const updated = await toggleRestaurantOpen(activeRestaurant.id, next);
      if (updated) {
        setActiveRestaurant(updated);
        setRestaurants((prev) =>
          prev.map((r) => (r.id === updated.id ? updated : r))
        );
        fetch("/api/zoho/sync-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "restaurant",
            id: updated.id,
            is_open: updated.is_open,
            is_verified: updated.is_verified,
          }),
        }).catch(() => {});
      }
    } catch (err) {
      setActiveRestaurant({ ...activeRestaurant, is_open: !next });
      setActionError(
        err instanceof Error ? err.message : "Failed to toggle store online status."
      );
    } finally {
      setTogglingOpen(false);
    }
  }

  async function handleOrderProgress(
    orderId: string,
    nextStatus: PartnerOrderStatus,
    prepMins?: number
  ) {
    setUpdatingOrderId(orderId);
    setActionError(null);
    const acceptedAtNow =
      nextStatus === "accepted" ? new Date().toISOString() : undefined;
    // Optimistic state update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              ...(typeof prepMins === "number" ? { prep_mins: prepMins } : {}),
              ...(acceptedAtNow && !o.accepted_at ? { accepted_at: acceptedAtNow } : {}),
            }
          : o
      )
    );
    try {
      const updated = await updateOrderStatus(orderId, nextStatus, prepMins);
      if (updated) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? updated : o))
        );
      }
      fetch("/api/zoho/sync-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "order",
          id: orderId,
          status: nextStatus,
        }),
      }).catch(() => {});
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to update order status."
      );
      await loadDashboard();
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function handleMarkPaymentCollected(orderId: string) {
    setUpdatingOrderId(orderId);
    setActionError(null);
    try {
      await markOrderPaymentCollected(orderId);
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId ? { ...order, payment_status: "paid" } : order
        )
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to reconcile payment."
      );
      await loadDashboard();
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function handleToggleStock(item: DbMenuItem) {
    const next = !item.is_available;
    setMenuItems((prev) =>
      prev.map((m) => (m.id === item.id ? { ...m, is_available: next } : m))
    );
    try {
      await toggleMenuItemAvailability(item.id, next);
    } catch (err) {
      setMenuItems((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, is_available: !next } : m))
      );
      setActionError(
        err instanceof Error ? err.message : "Failed to update menu availability."
      );
    }
  }

  async function handleAddDish(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRestaurant) return;
    const price = Number(newDishPrice);
    if (!newDishName.trim() || !Number.isFinite(price) || price <= 0) return;

    setAddingDish(true);
    try {
      const created = await addPartnerMenuItem({
        restaurant_id: activeRestaurant.id,
        name: newDishName,
        category: newDishCat,
        offline_price: price,
        is_veg: newDishVeg,
      });
      setMenuItems((prev) => [created, ...prev]);
      setNewDishName("");
      setNewDishPrice("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add dish.");
    } finally {
      setAddingDish(false);
    }
  }

  async function handleSimulateTestOrder() {
    if (!activeRestaurant) return;
    const sampleDish = menuItems.find((m) => m.is_available) ?? {
      id: "demo-dish",
      name: "Chennai Chicken Dum Biryani",
      offline_price: 240,
      is_veg: false,
    };
    await insertOrder({
      restaurant_id: activeRestaurant.id,
      customer_name: "Karthik Sundaram",
      customer_phone: "+91 98401 55210",
      delivery_address: `42 Anna Salai, ${activeRestaurant.area}, Chennai`,
      items: [
        {
          menu_item_id: sampleDish.id,
          name: sampleDish.name,
          offline_price: sampleDish.offline_price,
          quantity: 1,
          is_veg: sampleDish.is_veg,
        },
      ],
      food_total: sampleDish.offline_price,
      delivery_fee: 25,
    });
  }

  async function handleSignOut() {
    if (supabaseConfigured) {
      await signOutPartner();
      setAuthUserEmail(null);
    } else {
      setDemoLocked(true);
    }
  }

  // Protected Auth Gate Screen
  if (!checkingAuth && !isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0D0D0D] px-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-[#262626] bg-[#161616] p-5 shadow-2xl sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#B8FF3B]/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#B8FF3B]">
              <Lock className="h-3 w-3" /> Kitchen Portal
            </span>
            <Link
              href="/onboarding"
              className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#B8FF3B] hover:underline"
            >
              Onboard New Shop →
            </Link>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight">
            Sign in to Your Kitchen Dashboard
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
            Authenticated restaurant owners manage live orders, toggle Online / Offline
            store availability, and sync counter menus at 0% commission.
          </p>

          {supabaseConfigured ? (
            <div className="mt-6">
              <SupabaseAuthCard
                redirectPath="/"
                emailPlaceholder="owner@gmail.com"
              />
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={() => setDemoLocked(false)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] py-3.5 text-sm font-bold text-[#0D0D0D]"
              >
                <Store className="h-4 w-4" />
                Enter Partner Preview Session
              </button>
              <Link
                href="/onboarding"
                className="block w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 text-center text-xs font-bold text-white hover:border-[#B8FF3B]"
              >
                Onboard a New Restaurant →
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  const newOrders = orders.filter((o) => o.status === "new");
  const activeKitchenOrders = orders.filter((o) =>
    ["accepted", "preparing", "ready", "picked_up"].includes(o.status)
  );
  const completedOrders = orders.filter(
    (o) => o.status === "delivered" || o.status === "cancelled"
  );

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-white">
      {/* Top Partner Control Bar */}
      <header className="sticky top-0 z-40 border-b border-[#262626] bg-[#0D0D0D]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight">
              Net<span className="text-[#B8FF3B]">Bite</span>{" "}
              <span className="font-mono text-xs font-semibold text-[#A1A1AA]">
                KITCHEN PORTAL
              </span>
            </span>
            <a
              href={process.env.NEXT_PUBLIC_CUSTOMER_URL ?? "http://localhost:3000"}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-full border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-white sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Customer Site
            </a>
          </div>

          <div className="flex items-center gap-2">
            {/* Realtime Link Indicator */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase ${
                realtimeState === "SUBSCRIBED"
                  ? "border-[#B8FF3B]/40 bg-[#B8FF3B]/15 text-[#B8FF3B]"
                  : realtimeState === "SANDBOX"
                    ? "border-sky-400/40 bg-sky-500/10 text-sky-300"
                    : "border-[#262626] bg-[#161616] text-[#A1A1AA]"
              }`}
            >
              <Radio className="h-3 w-3 animate-pulse" />
              {realtimeState === "SUBSCRIBED"
                ? "Supabase Realtime Live"
                : realtimeState === "SANDBOX"
                  ? "Live Sync Preview"
                  : realtimeState}
            </span>

            {/* Chime Sound Toggle + Unlock Audio */}
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) {
                  soundEnabledRef.current = true;
                  playKitchenChime();
                }
              }}
              title="Toggle new-order chime alert"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                soundEnabled
                  ? "border-[#B8FF3B]/40 bg-[#B8FF3B]/10 text-[#B8FF3B]"
                  : "border-[#262626] bg-[#161616] text-[#A1A1AA]"
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {soundEnabled ? "Chime On" : "Muted"}
              </span>
            </button>

            <Link
              href="/onboarding"
              className="hidden items-center gap-1.5 rounded-full border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-bold text-white hover:border-[#B8FF3B] sm:inline-flex"
            >
              <Plus className="h-3.5 w-3.5 text-[#B8FF3B]" />
              Onboard Outlet
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out / Lock dashboard"
              className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#161616] px-3 py-1.5 text-xs font-semibold text-[#A1A1AA] hover:border-rose-400 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        {actionError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
            {actionError}
          </div>
        )}

        {/* Empty state if owner has zero outlets yet */}
        {!loadingData && !activeRestaurant ? (
          <div className="rounded-3xl border border-dashed border-[#262626] bg-[#161616] p-12 text-center">
            <Store className="mx-auto h-10 w-10 text-[#FF5A1F]" />
            <h1 className="mt-4 text-2xl font-bold">
              No Kitchens Linked to This Account Yet
            </h1>
            <p className="mx-auto mt-2 max-w-md text-xs text-[#A1A1AA]">
              Register your Chennai restaurant and import your offline counter menu in
              under 2 minutes at 0% commission.
            </p>
            <Link
              href="/onboarding"
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-6 py-3.5 text-sm font-bold text-[#0D0D0D]"
            >
              Start Partner Onboarding →
            </Link>
          </div>
        ) : (
          <>
            {/* Outlet Header + Big Online / Offline Store Toggle */}
            <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#FF5A1F] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                      {activeRestaurant?.cuisine ?? "Kitchen"}
                    </span>
                    <span className="font-mono text-xs text-[#A1A1AA]">
                      {activeRestaurant?.area}, Chennai · UPI:{" "}
                      <span className="text-white">{activeRestaurant?.upi_id}</span>
                    </span>
                  </div>
                  <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                    {activeRestaurant?.name ?? "Loading kitchen…"}
                  </h1>

                  {restaurants.length > 1 && (
                    <div className="pt-2">
                      <select
                        value={activeRestaurant?.id ?? ""}
                        onChange={(e) => setSelectedRestaurantId(e.target.value)}
                        className="rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-1.5 text-xs font-bold text-white outline-none focus:border-[#B8FF3B]"
                      >
                        {restaurants.map((r) => (
                          <option key={r.id} value={r.id}>
                            Switch Outlet: {r.name} ({r.area})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Online / Offline Store Toggle + Dev Simulate Button */}
                <div className="flex flex-wrap items-center gap-3">
                  {!supabaseConfigured && activeRestaurant && (
                    <button
                      type="button"
                      onClick={handleSimulateTestOrder}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 text-xs font-bold text-[#B8FF3B] transition hover:border-[#B8FF3B]"
                    >
                      <BellRing className="h-4 w-4" />
                      Simulate Incoming Order
                    </button>
                  )}

                  {activeRestaurant && (
                    <button
                      type="button"
                      disabled={togglingOpen}
                      onClick={handleToggleOpen}
                      className={`inline-flex items-center gap-3 rounded-2xl border-2 px-5 py-3 text-xs font-bold transition active:scale-[0.98] ${
                        activeRestaurant.is_open
                          ? "border-[#B8FF3B] bg-[#B8FF3B]/15 text-[#B8FF3B] shadow-[0_0_24px_rgba(184,255,59,0.2)]"
                          : "border-[#262626] bg-[#0D0D0D] text-[#A1A1AA]"
                      }`}
                    >
                      <Power className="h-4 w-4" />
                      <div className="text-left">
                        <div className="font-mono text-[10px] uppercase">
                          Store Status
                        </div>
                        <div className="text-sm">
                          {activeRestaurant.is_open
                            ? "ONLINE · ACCEPTING"
                            : "OFFLINE · PAUSED"}
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Kitchen Metrics Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricTile
                label="Incoming New"
                value={String(newOrders.length)}
                accent={newOrders.length > 0 ? "lime" : undefined}
              />
              <MetricTile
                label="In Preparation / Ready"
                value={String(activeKitchenOrders.length)}
                accent={activeKitchenOrders.length > 0 ? "tangerine" : undefined}
              />
              <MetricTile
                label="Completed Today"
                value={String(completedOrders.length)}
              />
              <MetricTile
                label="Menu Items Active"
                value={`${menuItems.filter((m) => m.is_available).length}/${menuItems.length}`}
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left 7 Cols: Live Realtime Orders Feed */}
              <div className="space-y-6 lg:col-span-7">
                {/* New Orders (Pulsing #B8FF3B Border) */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                      <Bell className="h-5 w-5 text-[#B8FF3B]" />
                      Incoming Orders ({newOrders.length})
                    </h2>
                    <span className="font-mono text-[11px] text-[#A1A1AA]">
                      Direct payout · ₹0 Commission
                    </span>
                  </div>

                  {newOrders.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-[#262626] bg-[#161616] p-8 text-center">
                      <p className="text-sm font-bold text-white">
                        Listening for incoming customer orders…
                      </p>
                      <p className="mt-1 text-xs text-[#A1A1AA]">
                        Place an order from the customer storefront cart and it will appear
                        here immediately with a bell alert.
                      </p>
                    </div>
                  ) : (
                    <AnimatePresence initial={false}>
                      <div className="space-y-3">
                        {newOrders.map((order) => (
                          <OrderTicketCard
                            key={order.id}
                            order={order}
                            nowMs={nowMs}
                            isNewPulse
                            updating={updatingOrderId === order.id}
                            onProgress={handleOrderProgress}
                            onMarkPaymentCollected={handleMarkPaymentCollected}
                            onOpenInvoice={() =>
                              setActiveInvoice(
                                buildInvoiceFromDbOrder(order, activeRestaurant)
                              )
                            }
                          />
                        ))}
                      </div>
                    </AnimatePresence>
                  )}
                </section>

                {/* Active Kitchen Pipeline */}
                <section className="space-y-3">
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <ChefHat className="h-5 w-5 text-[#FF5A1F]" />
                    Active Kitchen Pipeline ({activeKitchenOrders.length})
                  </h2>

                  {activeKitchenOrders.length === 0 ? (
                    <div className="rounded-2xl border border-[#262626] bg-[#161616] p-5 text-xs text-[#A1A1AA]">
                      Accepted orders move here through Preparing → Ready for Rider Pickup.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeKitchenOrders.map((order) => (
                        <OrderTicketCard
                          key={order.id}
                          order={order}
                          nowMs={nowMs}
                          updating={updatingOrderId === order.id}
                          onProgress={handleOrderProgress}
                          onMarkPaymentCollected={handleMarkPaymentCollected}
                          onOpenInvoice={() =>
                            setActiveInvoice(
                              buildInvoiceFromDbOrder(order, activeRestaurant)
                            )
                          }
                        />
                      ))}
                    </div>
                  )}
                </section>

                {/* Completed / Delivered History */}
                {completedOrders.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-[#A1A1AA]">
                      <CheckCircle2 className="h-5 w-5 text-[#B8FF3B]" />
                      Completed &amp; Cancelled History ({completedOrders.length})
                    </h2>
                    <div className="space-y-3">
                      {completedOrders.map((order) => (
                        <OrderTicketCard
                          key={order.id}
                          order={order}
                          nowMs={nowMs}
                          updating={updatingOrderId === order.id}
                          onProgress={handleOrderProgress}
                          onMarkPaymentCollected={handleMarkPaymentCollected}
                          onOpenInvoice={() =>
                            setActiveInvoice(
                              buildInvoiceFromDbOrder(order, activeRestaurant)
                            )
                          }
                        />
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* Right 5 Cols: Live Menu Availability Toggle + Quick Add */}
              <div className="space-y-5 lg:col-span-5">
                <section className="rounded-3xl border border-[#262626] bg-[#161616] p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                      <Utensils className="h-4 w-4 text-[#B8FF3B]" />
                      Live Menu Stock
                    </h2>
                    <span className="font-mono text-[11px] text-[#A1A1AA]">
                      Exact Offline Prices
                    </span>
                  </div>

                  {menuItems.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-[#262626] bg-[#0D0D0D] p-5 text-xs text-[#A1A1AA]">
                      No dishes yet. Add a dish below at counter rates.
                    </p>
                  ) : (
                    <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                      {menuItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                  item.is_veg ? "bg-[#B8FF3B]" : "bg-[#FF5A1F]"
                                }`}
                              />
                              <p
                                className={`truncate text-xs font-bold ${
                                  item.is_available
                                    ? "text-white"
                                    : "text-[#A1A1AA] line-through"
                                }`}
                              >
                                {item.name}
                              </p>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-[#A1A1AA]">
                              ₹{item.offline_price} · {item.category}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleStock(item)}
                            className={`shrink-0 rounded-xl border px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                              item.is_available
                                ? "border-[#B8FF3B]/40 bg-[#B8FF3B]/15 text-[#B8FF3B] hover:bg-[#B8FF3B]/25"
                                : "border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                            }`}
                          >
                            {item.is_available ? "In Stock" : "Sold Out"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick Add Dish Form */}
                  <form
                    onSubmit={handleAddDish}
                    className="mt-5 space-y-3 border-t border-[#262626] pt-4"
                  >
                    <p className="font-mono text-xs font-bold uppercase text-white">
                      + Add Counter-Priced Dish
                    </p>
                    <input
                      type="text"
                      required
                      value={newDishName}
                      onChange={(e) => setNewDishName(e.target.value)}
                      placeholder="Dish name"
                      className="w-full rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs text-white outline-none focus:border-[#B8FF3B]"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={newDishCat}
                        onChange={(e) => setNewDishCat(e.target.value)}
                        placeholder="Category"
                        className="rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs text-white outline-none focus:border-[#B8FF3B]"
                      />
                      <input
                        type="number"
                        required
                        min={1}
                        value={newDishPrice}
                        onChange={(e) => setNewDishPrice(e.target.value)}
                        placeholder="₹ Price"
                        className="rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#B8FF3B]"
                      />
                      <button
                        type="button"
                        onClick={() => setNewDishVeg((v) => !v)}
                        className={`rounded-xl border text-[11px] font-bold ${
                          newDishVeg
                            ? "border-[#B8FF3B]/50 bg-[#B8FF3B]/15 text-[#B8FF3B]"
                            : "border-[#FF5A1F]/50 bg-[#FF5A1F]/15 text-[#FF5A1F]"
                        }`}
                      >
                        {newDishVeg ? "Veg" : "Non-Veg"}
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={addingDish}
                      className="w-full rounded-xl bg-[#B8FF3B] py-2.5 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105 disabled:opacity-60"
                    >
                      {addingDish ? "Adding…" : "Add to Live Menu"}
                    </button>
                  </form>
                </section>
              </div>
            </div>
          </>
        )}
      </main>

      <InstantInvoiceModal
        invoice={activeInvoice}
        onClose={() => setActiveInvoice(null)}
      />
    </div>
  );
}

function MetricTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "lime" | "tangerine";
}) {
  return (
    <div className="rounded-2xl border border-[#262626] bg-[#161616] p-4">
      <div className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">
        {label}
      </div>
      <div
        className={`mt-1 font-mono text-2xl font-bold ${
          accent === "lime"
            ? "text-[#B8FF3B]"
            : accent === "tangerine"
              ? "text-[#FF5A1F]"
              : "text-white"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function OrderTicketCard({
  order,
  nowMs,
  isNewPulse,
  updating,
  onProgress,
  onMarkPaymentCollected,
  onOpenInvoice,
}: {
  order: DbOrder;
  nowMs: number;
  isNewPulse?: boolean;
  updating: boolean;
  onProgress: (orderId: string, nextStatus: PartnerOrderStatus, prepMins?: number) => void;
  onMarkPaymentCollected: (orderId: string) => void;
  onOpenInvoice: () => void;
}) {
  const badge = STATUS_BADGE[order.status] ?? STATUS_BADGE.new;
  const isCancelled = order.status === "cancelled";
  const [selectedPrepMins, setSelectedPrepMins] = useState<number>(
    typeof order.prep_mins === "number" && order.prep_mins > 0
      ? order.prep_mins
      : 15
  );
  const isPaid = order.payment_status === "paid";
  const isRefunded = order.payment_status === "refunded";
  const createdMs = Date.parse(order.created_at);
  const coolingSecsLeft =
    isCancelled ||
    ["picked_up", "delivered"].includes(order.status) ||
    Number.isNaN(createdMs)
      ? 0
      : Math.max(0, 120 - Math.max(0, Math.floor((nowMs - createdMs) / 1000)));
  const coolingTimerLabel = `${String(Math.floor(coolingSecsLeft / 60)).padStart(
    2,
    "0"
  )}:${String(coolingSecsLeft % 60).padStart(2, "0")}`;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={
        isNewPulse
          ? {
              opacity: 1,
              y: 0,
              scale: 1,
              boxShadow: [
                "0 0 0px rgba(184,255,59,0.2)",
                "0 0 28px rgba(184,255,59,0.45)",
                "0 0 0px rgba(184,255,59,0.2)",
              ],
            }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={
        isNewPulse
          ? {
              boxShadow: { repeat: Infinity, duration: 1.8, ease: "easeInOut" },
              duration: 0.28,
            }
          : { duration: 0.25 }
      }
      className={`rounded-3xl bg-[#161616] p-5 ${
        isCancelled
          ? "border border-rose-500/40 opacity-90"
          : isNewPulse
            ? "border-2 border-[#B8FF3B]"
            : "border border-[#262626]"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#262626] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-white">
              #{order.id.slice(0, 8).toUpperCase()}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${badge.badgeClass}`}
            >
              {badge.label}
            </span>
            {coolingSecsLeft > 0 && (
              <span className="rounded-full border border-[#B8FF3B]/45 bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                2m Cooling: {coolingTimerLabel} (items may update)
              </span>
            )}
            {typeof order.prep_mins === "number" && order.prep_mins > 0 && !isCancelled && (
              <span className="rounded-full border border-[#262626] bg-[#0D0D0D] px-2 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                {order.prep_mins}m prep
              </span>
            )}
          </div>
          <p className="mt-1 text-sm font-bold text-white">
            {order.customer_name}
          </p>
        </div>

        <div className="text-right font-mono">
          <div className={`text-lg font-bold ${isCancelled ? "text-rose-300 line-through" : "text-[#B8FF3B]"}`}>
            ₹{order.food_total}
          </div>
          <div
            className={`text-[10px] font-semibold ${
              isCancelled
                ? "text-rose-300"
                : isPaid
                  ? "text-emerald-400"
                  : "text-amber-300"
            }`}
          >
            {isCancelled
              ? isRefunded
                ? "CANCELLED · REFUNDED"
                : "CANCELLED FREE · ₹0 DUE"
              : isPaid
                ? `PAID ₹${order.grand_total}`
                : order.payment_method === "cod"
                  ? `UNPAID · COD Collect ₹${order.grand_total}`
                  : `UNPAID · UPI Collect ₹${order.grand_total}`}
          </div>
        </div>
      </div>

      {/* Customer contact & drop */}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#A1A1AA]">
        <span className="inline-flex items-center gap-1.5">
          <Phone className="h-3.5 w-3.5 text-[#B8FF3B]" />
          {order.customer_phone}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-[#FF5A1F]" />
          {order.delivery_address}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
          <Clock className="h-3 w-3" />
          {formatRelativeTime(order.created_at, nowMs)}
        </span>
      </div>

      {/* Itemized food list */}
      <div className="mt-3 space-y-1 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3 font-mono text-xs">
        {(order.items ?? []).map((it, idx) => (
          <div
            key={`${it.menu_item_id}-${idx}`}
            className="flex justify-between text-white"
          >
            <span>
              {it.quantity}× {it.name}
            </span>
            <span className="text-[#A1A1AA]">
              ₹{Number(it.offline_price) * Number(it.quantity)}
            </span>
          </div>
        ))}
      </div>

      {isCancelled && (
        <div className="mt-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <span className="font-bold">Cancelled by customer during 2-min cooling window:</span>{" "}
          {order.cancel_reason || "Stop kitchen preparation and void ticket."}
        </div>
      )}

      {/* Real-time Prep ETA selector before accepting */}
      {order.status === "new" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3 py-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            Set Real Kitchen ETA
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[10, 15, 20, 25, 30].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedPrepMins(m)}
                className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                  selectedPrepMins === m
                    ? "bg-[#B8FF3B] text-[#0D0D0D]"
                    : "border border-[#262626] bg-[#161616] text-[#A1A1AA] hover:text-white"
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>
      )}

      {/* One-Tap Status Progression Buttons */}
      <div className="mt-4 flex flex-wrap gap-2">
        {order.status === "delivered" &&
          ["cod", "upi_delivery"].includes(order.payment_method ?? "") &&
          (order.payment_status ?? "pending") === "pending" && (
            <button
              type="button"
              disabled={updating}
              onClick={() => onMarkPaymentCollected(order.id)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] px-5 py-3 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105 disabled:opacity-60"
            >
              Mark Cash / UPI Collected ✓
            </button>
          )}
        {order.status === "new" && (
          <button
            type="button"
            disabled={updating}
            onClick={() => onProgress(order.id, "accepted", selectedPrepMins)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] px-5 py-3 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            Accept Order ({selectedPrepMins}m prep)
          </button>
        )}

        {order.status === "accepted" && (
          <button
            type="button"
            disabled={updating}
            onClick={() => onProgress(order.id, "preparing")}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#FF5A1F] px-5 py-3 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            <ChefHat className="h-4 w-4" />
            Mark Preparing
          </button>
        )}

        {order.status === "preparing" && (
          <button
            type="button"
            disabled={updating}
            onClick={() => onProgress(order.id, "ready")}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] px-5 py-3 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105 disabled:opacity-60"
          >
            <PackageCheck className="h-4 w-4" />
            Ready for Rider Pickup
          </button>
        )}

        {order.status === "ready" && (
          <button
            type="button"
            disabled={updating}
            onClick={() => onProgress(order.id, "picked_up")}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/15 px-5 py-3 text-xs font-bold text-[#B8FF3B] transition hover:bg-[#B8FF3B]/25 disabled:opacity-60"
          >
            <Truck className="h-4 w-4" />
            Hand Off to Rider (Picked Up)
          </button>
        )}

        {order.status === "picked_up" && (
          <button
            type="button"
            disabled={updating}
            onClick={() => onProgress(order.id, "delivered")}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-5 py-3 text-xs font-bold text-white transition hover:border-[#B8FF3B] disabled:opacity-60"
          >
            Mark Delivered
          </button>
        )}

        <button
          type="button"
          onClick={onOpenInvoice}
          className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 text-xs font-bold text-white transition hover:border-[#B8FF3B] hover:text-[#B8FF3B]"
        >
          <FileText className="h-3.5 w-3.5 text-[#B8FF3B]" />
          Invoice
        </button>
      </div>
    </motion.article>
  );
}

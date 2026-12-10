"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CHENNAI_ZONES,
  type NetBiteCategory,
  type NetBiteMenuItem,
  type NetBiteOrder,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import {
  createSupabaseBrowserClient,
  type DbMenuItem,
  type DbRestaurant,
  fetchCustomerOrderHistory,
  getSandboxPublicRestaurants,
  insertOrder,
  isGoogleAuthEnabledInSupabase,
  isSupabaseConfigured,
  saveOrderToCustomerHistory,
} from "@/lib/supabase";

export interface AuthUser {
  id: string;
  email?: string;
  phone?: string;
  name?: string;
  avatarUrl?: string;
}

const CUISINE_IMAGES: Array<{ match: string; image: string; category: Exclude<NetBiteCategory, "All"> }> = [
  { match: "biryani", image: "/images/food/biryani.jpg", category: "Biryani" },
  { match: "shawarma", image: "/images/food/shawarma.jpg", category: "Shawarma" },
  { match: "tiffin", image: "/images/food/dosa.jpg", category: "South Indian Tiffin" },
  { match: "dosa", image: "/images/food/dosa.jpg", category: "South Indian Tiffin" },
  { match: "south indian", image: "/images/food/dosa.jpg", category: "South Indian Tiffin" },
  { match: "burger", image: "/images/food/burger.jpg", category: "Burgers" },
  { match: "momo", image: "/images/food/noodles.jpg", category: "Momos" },
  { match: "coffee", image: "/images/food/coffee.jpg", category: "Cold Coffee" },
];

function resolveCategoryAndCover(cuisine: string): {
  category: Exclude<NetBiteCategory, "All">;
  cover: string;
} {
  const lower = cuisine.toLowerCase();
  const found = CUISINE_IMAGES.find((c) => lower.includes(c.match));
  if (found) {
    return { category: found.category, cover: found.image };
  }
  return { category: "Biryani", cover: "/images/food/biryani.jpg" };
}

function mapDbRestaurantToStorefront(
  r: DbRestaurant,
  items: DbMenuItem[]
): NetBiteRestaurant {
  const zoneMatch =
    CHENNAI_ZONES.find(
      (z) => z.label.toLowerCase() === r.area.toLowerCase()
    ) ?? CHENNAI_ZONES[2];
  const { category, cover } = resolveCategoryAndCover(r.cuisine);

  return {
    id: r.id,
    name: r.name,
    category,
    cuisines: [r.cuisine, r.area],
    zone: r.area,
    address: `${r.area}, Chennai`,
    lat: zoneMatch.lat,
    lng: zoneMatch.lng,
    prep_mins:
      r.id === "b0bda000-1111-4000-8000-000000000001" ||
      r.name.toLowerCase().includes("netbite live kitchen")
        ? 15
        : 18,
    rating: 4.8,
    verified_menu: true,
    is_veg_only:
      items.length > 0 && items.every((m) => Boolean(m.is_veg)),
    cover_image: cover,
    tagline: "Verified exact counter menu price · 0% commission.",
    commission_rate: 0,
    items: items.map((m): NetBiteMenuItem => ({
      id: m.id,
      restaurant_id: r.id,
      name: m.name,
      description: `${m.category} · Exact offline counter price`,
      offline_price: Number(m.offline_price),
      other_app_price: Math.round(Number(m.offline_price) * 1.32),
      is_veg: Boolean(m.is_veg),
      image_url: cover,
    })),
  };
}

function toAuthUser(u: {
  id: string;
  email?: string;
  phone?: string;
  user_metadata?: Record<string, unknown>;
}): AuthUser {
  const metaName =
    typeof u.user_metadata?.full_name === "string"
      ? u.user_metadata.full_name
      : typeof u.user_metadata?.name === "string"
        ? u.user_metadata.name
        : undefined;
  const metaPhone =
    u.phone ||
    (typeof u.user_metadata?.phone === "string" ? u.user_metadata.phone : undefined);
  const metaAvatar =
    typeof u.user_metadata?.avatar_url === "string"
      ? u.user_metadata.avatar_url
      : undefined;
  return {
    id: u.id,
    email: u.email,
    phone: metaPhone,
    name: metaName,
    avatarUrl: metaAvatar,
  };
}

/**
 * Supabase + Google OAuth hook.
 */
export function useGoogleAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      queueMicrotask(() => setLoading(false));
      return;
    }

    isGoogleAuthEnabledInSupabase()
      .then((enabled) => setGoogleEnabled(enabled))
      .catch(() => setGoogleEnabled(null));

    const finishLoadUser = () =>
      supabase.auth.getUser().then(({ data }) => {
        if (data.user) {
          setUser(toAuthUser(data.user));
        }
        setLoading(false);
      });

    // Fallback: if Supabase OAuth redirected to /?code=... instead of /auth/callback
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const oauthCode = url.searchParams.get("code");
      if (oauthCode) {
        url.searchParams.delete("code");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        void supabase.auth
          .exchangeCodeForSession(oauthCode)
          .catch(() => null)
          .finally(() => {
            void finishLoadUser();
          });
      } else {
        void finishLoadUser();
      }
    } else {
      void finishLoadUser();
    }

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      setUser(u ? toAuthUser(u) : null);
      setLoading(false);
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async (nextPath = "/") => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return {
        configured: false,
        message:
          "Add NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY to enable live Google OAuth.",
      };
    }
    const googleEnabled = await isGoogleAuthEnabledInSupabase();
    if (googleEnabled === false) {
      return {
        configured: true,
        error:
          "Google OAuth provider is currently disabled in Supabase Auth (Authentication → Providers → Google). Enable Google there or sign in via Email Magic Link below.",
      };
    }
    const safeNext =
      nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
    if (typeof document !== "undefined") {
      const secureAttr = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `netbite_oauth_next=${encodeURIComponent(safeNext)}; Path=/; Max-Age=600; SameSite=Lax${secureAttr}`;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      return { configured: true, error: error.message };
    }
    return { configured: true };
  }, []);

  const signInWithEmail = useCallback(async (email: string) => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
      return {
        configured: true,
        error: "Enter a valid email address (for example, name@gmail.com).",
      };
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return {
        configured: false,
        error:
          "Add NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY to enable email sign-in.",
      };
    }
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: clean,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2F`,
        },
      });
      if (error) {
        return { configured: true, error: error.message };
      }
      return { configured: true };
    } catch (err) {
      return {
        configured: true,
        error:
          err instanceof Error
            ? err.message
            : "Could not send magic link right now. Please try again.",
      };
    }
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (supabase) await supabase.auth.signOut();
    setUser(null);
  }, []);

  return {
    user,
    loading,
    googleEnabled,
    isSupabaseConnected: isSupabaseConfigured(),
    signInWithGoogle,
    signInWithEmail,
    signOut,
  };
}

/**
 * Loads verified Chennai restaurants + menu_items from Supabase (`restaurants`, `menu_items`)
 * when configured, or syncs seamlessly with user-added Partner Onboarding + Dashboard shops.
 */
export function useNetBiteRestaurants() {
  const [restaurants, setRestaurants] = useState<NetBiteRestaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"local" | "supabase">("local");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();

    if (supabase) {
      let cancelled = false;

      const fetchLiveRestaurants = () => {
        Promise.all([
          supabase.from("restaurants").select("*").eq("is_open", true),
          supabase.from("menu_items").select("*").eq("is_available", true),
        ])
          .then(([restRes, menuRes]) => {
            if (cancelled) return;
            const rows = (restRes.data as DbRestaurant[] | null) ?? [];
            const items = (menuRes.data as DbMenuItem[] | null) ?? [];
            const mapped = rows
              .map((r) =>
                mapDbRestaurantToStorefront(
                  r,
                  items.filter((m) => m.restaurant_id === r.id)
                )
              )
              .filter((r) => r.items.length > 0);
            setRestaurants(mapped);
            setSource("supabase");
            setLoading(false);
          })
          .catch(() => {
            if (!cancelled) setLoading(false);
          });
      };

      fetchLiveRestaurants();

      const rtChannel = supabase
        .channel("public-storefront-shops")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "restaurants" },
          fetchLiveRestaurants
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "menu_items" },
          fetchLiveRestaurants
        )
        .subscribe();

      return () => {
        cancelled = true;
        void supabase.removeChannel(rtChannel);
      };
    }

    // Local sandbox sync across storefront <-> onboarding <-> dashboard
    const refreshFromSandbox = () => {
      const { restaurants: sbRest, menuItems: sbMenu } =
        getSandboxPublicRestaurants();
      const mapped = sbRest
        .map((r) =>
          mapDbRestaurantToStorefront(
            r,
            sbMenu.filter((m) => m.restaurant_id === r.id)
          )
        )
        .filter((r) => r.items.length > 0);
      setRestaurants(mapped);
      setLoading(false);
    };

    refreshFromSandbox();

    const ch =
      "BroadcastChannel" in window
        ? new BroadcastChannel("netbite_orders_realtime")
        : null;
    const onMsg = (e: MessageEvent<{ type?: string }>) => {
      if (
        e.data?.type === "RESTAURANT_UPDATE" ||
        e.data?.type === "MENU_UPDATE"
      ) {
        refreshFromSandbox();
      }
    };
    ch?.addEventListener("message", onMsg);
    window.addEventListener("storage", refreshFromSandbox);

    return () => {
      ch?.removeEventListener("message", onMsg);
      ch?.close();
      window.removeEventListener("storage", refreshFromSandbox);
    };
  }, []);

  return { restaurants, loading, source };
}

/**
 * Inserts a real NetBite order enforcing platform_fee = 15 & ₹0 menu markup.
 */
export function useCreateNetBiteOrder() {
  const submitOrder = useCallback(
    async (
      order: NetBiteOrder,
      customer: {
        name: string;
        phone: string;
        deliveryAddress: string;
        lat: number;
        lng: number;
      }
    ): Promise<NetBiteOrder> => {
      const { order: savedOrder } = await insertOrder({
        restaurant_id: order.restaurant_id,
        customer_name: customer.name,
        customer_phone: customer.phone,
        delivery_address: customer.deliveryAddress,
        items: order.items.map((i) => ({
          menu_item_id: i.menu_item_id,
          name: i.name,
          offline_price: i.offline_price,
          quantity: i.quantity,
          is_veg: i.is_veg,
        })),
        food_total: order.item_total,
        delivery_fee: order.delivery_fee,
        customer_lat: customer.lat,
        customer_lng: customer.lng,
        payment_method: order.payment_method,
        prep_mode: order.prep_mode,
        prep_mins: order.prep_mins,
      });

      const serverDelivery = Number(savedOrder.delivery_fee ?? order.delivery_fee);
      const serverGrandTotal = Number(savedOrder.grand_total ?? order.grand_total);
      const resolvedPrepMins =
        typeof savedOrder.prep_mins === "number" && savedOrder.prep_mins > 0
          ? savedOrder.prep_mins
          : order.prep_mins && order.prep_mins > 0
            ? order.prep_mins
            : 15;
      const persistedOrder: NetBiteOrder = {
        ...order,
        id: savedOrder.id,
        restaurant_id: savedOrder.restaurant_id || order.restaurant_id,
        customer_name: savedOrder.customer_name,
        customer_phone: savedOrder.customer_phone,
        delivery_address: savedOrder.delivery_address,
        items:
          savedOrder.items && savedOrder.items.length > 0
            ? savedOrder.items.map((it) => ({
                menu_item_id: it.menu_item_id,
                name: it.name,
                offline_price: Number(it.offline_price),
                other_app_price: Math.round(Number(it.offline_price) * 1.32),
                quantity: Number(it.quantity),
                is_veg: Boolean(it.is_veg),
              }))
            : order.items,
        item_total: Number(savedOrder.food_total ?? order.item_total),
        delivery_fee: serverDelivery,
        platform_fee: 15,
        markup_fee: 0,
        tip_fee: 0,
        grand_total: serverGrandTotal,
        savings: Math.max(0, order.other_apps_total - serverGrandTotal),
        status: "ORDER_CONFIRMED",
        live_status: savedOrder.status,
        payment_method: savedOrder.payment_method ?? order.payment_method ?? "upi_delivery",
        payment_status: savedOrder.payment_status ?? order.payment_status ?? "pending",
        prep_mode: "standard",
        prep_mins: resolvedPrepMins,
        accepted_at: savedOrder.accepted_at,
      };
      saveOrderToCustomerHistory(persistedOrder);

      // ── Zoho CRM sync (fire-and-forget via server-side API route) ─────────
      // Cannot import zoho-crm server module from a "use client" file, so
      // we POST to our own API route which runs server-side with Zoho secrets.
      fetch("/api/zoho/sync-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: savedOrder.id,
          restaurantId: savedOrder.restaurant_id || order.restaurant_id,
          restaurantName: order.restaurant_name,
          restaurantArea: order.zone_label ?? "",
          customerName: savedOrder.customer_name,
          customerPhone: savedOrder.customer_phone,
          deliveryAddress: savedOrder.delivery_address,
          foodTotal: savedOrder.food_total,
          platformFee: 15,
          grandTotal: savedOrder.grand_total,
          status: savedOrder.status,
        }),
      }).catch((err) =>
        console.warn("[netbite-hooks] Zoho order sync fetch failed:", err)
      );

      return persistedOrder;
    },
    []
  );

  const syncWaitItem = useCallback(
    async (
      orderId: string,
      menuItemId: string
    ): Promise<{ ok: boolean; error?: string; order?: Record<string, unknown> }> => {
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          orderId
        )
      ) {
        return { ok: true };
      }
      try {
        const response = await fetch(
          `/api/netbite/orders/${encodeURIComponent(orderId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ menu_item_id: menuItemId }),
          }
        );
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          order?: Record<string, unknown>;
        };
        if (!response.ok) {
          return {
            ok: false,
            error:
              payload.error ??
              "Could not add item — 2-minute cooling window may have ended.",
          };
        }
        return { ok: true, order: payload.order };
      } catch (err) {
        console.warn("[netbite-hooks] failed to sync wait-item addition:", err);
        return {
          ok: false,
          error: "Network error while adding item during cooling window.",
        };
      }
    },
    []
  );

  const cancelActiveOrder = useCallback(
    async (
      orderId: string,
      reason?: string
    ): Promise<{ ok: boolean; error?: string; order?: Record<string, unknown> }> => {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          orderId
        );
      if (isUuid) {
        const response = await fetch(
          `/api/netbite/orders/${encodeURIComponent(orderId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "cancel",
              reason: reason?.trim() || undefined,
            }),
          }
        );
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          order?: Record<string, unknown>;
        };
        if (!response.ok) {
          throw new Error(
            payload.error ?? "Unable to cancel order within cooling window."
          );
        }
        if (typeof window !== "undefined" && "BroadcastChannel" in window) {
          const ch = new BroadcastChannel("netbite_orders_realtime");
          ch.postMessage({ type: "ORDER_CANCELLED", orderId });
          ch.close();
        }
        return { ok: true, order: payload.order };
      }
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        const ch = new BroadcastChannel("netbite_orders_realtime");
        ch.postMessage({ type: "ORDER_CANCELLED", orderId });
        ch.close();
      }
      return { ok: true };
    },
    []
  );

  return { submitOrder, syncWaitItem, cancelActiveOrder };
}

/**
 * Maintains live Order History (device storage + signed-in Supabase user orders)
 * with instant status updates via BroadcastChannel & Supabase Realtime.
 */
export function useCustomerOrderHistory() {
  const [orders, setOrders] = useState<NetBiteOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetchCustomerOrderHistory();
    setOrders(res.orders);
    setUserEmail(res.userEmail);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refresh();
    });

    const ch =
      typeof window !== "undefined" && "BroadcastChannel" in window
        ? new BroadcastChannel("netbite_orders_realtime")
        : null;
    const onBroadcast = () => {
      void refresh();
    };
    ch?.addEventListener("message", onBroadcast);
    window.addEventListener("storage", onBroadcast);
    window.addEventListener("netbite_history_updated", onBroadcast);

    const supabase = createSupabaseBrowserClient();
    const authSub = supabase?.auth.onAuthStateChange(() => {
      void refresh();
    }).data.subscription;

    const rtChannel = supabase
      ?.channel("customer-order-history-feed")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => {
          void refresh();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      ch?.removeEventListener("message", onBroadcast);
      ch?.close();
      window.removeEventListener("storage", onBroadcast);
      window.removeEventListener("netbite_history_updated", onBroadcast);
      authSub?.unsubscribe();
      if (supabase && rtChannel) {
        void supabase.removeChannel(rtChannel);
      }
    };
  }, [refresh]);

  return { orders, loading, userEmail, refresh };
}

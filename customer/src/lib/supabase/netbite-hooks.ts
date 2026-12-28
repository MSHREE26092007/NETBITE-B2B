"use client";
import { refreshWhileVisible } from "../../../../shared/order-flow";
import { kitchenLocation } from "../kitchen-location";

import { useCallback, useEffect, useState } from "react";
import {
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
  const zoneMatch = kitchenLocation(r);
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
    prep_mins: 18,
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
      setLoading(false);
      return;
    }

    isGoogleAuthEnabledInSupabase()
      .then((enabled) => setGoogleEnabled(enabled))
      .catch(() => setGoogleEnabled(null));

    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser({
          id: data.user.id,
          email: data.user.email,
          phone: data.user.phone,
          name: data.user.user_metadata?.full_name,
          avatarUrl: data.user.user_metadata?.avatar_url,
        });
      }
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      setUser(
        u
          ? {
              id: u.id,
              email: u.email,
              phone: u.phone,
              name: u.user_metadata?.full_name,
              avatarUrl: u.user_metadata?.avatar_url,
            }
          : null
      );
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
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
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

      let pending = false;
      let queued = false;
      const fetchLiveRestaurants = async () => {
        if (pending) { queued = true; return; }
        pending = true;
        try {
          const [restRes, menuRes] = await Promise.all([
            supabase.from("restaurants").select("id,name,cuisine,area,is_open,is_verified").eq("is_open", true).eq("is_verified", true),
            supabase.from("menu_items").select("id,restaurant_id,name,category,offline_price,is_veg,is_available").eq("is_available", true),
          ]);
          if (cancelled || restRes.error || menuRes.error) return;
          const byKitchen = new Map<string, DbMenuItem[]>();
          for (const item of menuRes.data) {
            const list = byKitchen.get(item.restaurant_id) ?? [];
            list.push(item);
            byKitchen.set(item.restaurant_id, list);
          }
          const mapped = restRes.data.map((r) => mapDbRestaurantToStorefront(
            r as DbRestaurant, byKitchen.get(r.id) ?? []
          )).filter(r => r.items.length > 0);
          setRestaurants(mapped);
          setSource("supabase");
        } finally {
          pending = false;
          if (!cancelled) {
            setLoading(false);
            if (queued) { queued = false; void fetchLiveRestaurants(); }
          }
        }
      };
      void fetchLiveRestaurants();
      const stop = refreshWhileVisible(fetchLiveRestaurants, 20000);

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
        stop();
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
      });

      const persistedOrder: NetBiteOrder = {
        ...order,
        id: savedOrder.id,
        items: savedOrder.items.map((item, i) => ({
          ...item, other_app_price: order.items[i]?.other_app_price ?? item.offline_price,
        })),
        created_at: savedOrder.created_at,
        item_total: Number(savedOrder.food_total),
        grand_total: Number(savedOrder.grand_total),
        delivery_fee: Number(savedOrder.grand_total) - Number(savedOrder.food_total) - 15,
        customer_name: savedOrder.customer_name,
        customer_phone: savedOrder.customer_phone,
        delivery_address: savedOrder.delivery_address,
        platform_fee: 15,
        markup_fee: 0,
        tip_fee: 0,
        status: "ORDER_CONFIRMED",
        live_status: savedOrder.status,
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
          restaurantId: order.restaurant_id,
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

  return { submitOrder };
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
    void refresh();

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
    const stop = refreshWhileVisible(refresh, 15000);
    const authSub = supabase?.auth.onAuthStateChange(() => {
      window.setTimeout(refresh, 0);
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
      ch?.removeEventListener("message", onBroadcast);
      ch?.close();
      window.removeEventListener("storage", onBroadcast);
      window.removeEventListener("netbite_history_updated", onBroadcast);
      stop();
      authSub?.unsubscribe();
      if (supabase && rtChannel) {
        void supabase.removeChannel(rtChannel);
      }
    };
  }, [refresh]);

  return { orders, loading, userEmail, refresh };
}

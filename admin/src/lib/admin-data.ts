import {
  type AdminRlsMode,
  createAdminSupabaseConnection,
} from "@/lib/supabase-admin";

export interface AdminOrderItemSummary {
  name: string;
  quantity: number;
  offline_price: number;
}

export interface AdminRestaurantRow {
  id: string;
  owner_id: string;
  name: string;
  area: string;
  cuisine: string;
  fssai_number: string | null;
  upi_id: string;
  phone: string;
  is_verified: boolean;
  is_open: boolean;
  created_at: string;
  menuCount: number;
  availableMenuCount: number;
  orderCount: number;
}

export interface AdminOrderRow {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_area: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  items: AdminOrderItemSummary[];
  food_total: number;
  platform_fee: number;
  grand_total: number;
  status: string;
  created_at: string;
}

export interface AdminSupportTicketRow {
  id: string;
  ticket_code: string;
  order_id: string | null;
  customer_name: string;
  customer_phone: string;
  category: string;
  preferred_resolution: string;
  priority: string;
  language: string;
  summary: string;
  status: string;
  admin_notes: string | null;
  created_at: string;
}

export interface AdminOverviewStats {
  gmv: number;
  platformFees: number;
  savings: number;
  orderCount: number;
  activeDeliveries: number;
  deliveredCount: number;
  restaurantCount: number;
  openRestaurantCount: number;
  verifiedRestaurantCount: number;
  menuItemCount: number;
  openSupportTickets: number;
}

export interface AdminOverviewPayload {
  supabaseConfigured: boolean;
  rlsMode: AdminRlsMode | null;
  stats: AdminOverviewStats;
  restaurants: AdminRestaurantRow[];
  orders: AdminOrderRow[];
  activeOrders: AdminOrderRow[];
  supportTickets: AdminSupportTicketRow[];
  error?: string;
}

const EMPTY_STATS: AdminOverviewStats = {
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

/**
 * Fetches live platform metrics, shops, menu counts, and order pipeline
 * directly from the Supabase NetBite schema.
 */
export async function fetchAdminOverview(): Promise<AdminOverviewPayload> {
  const conn = createAdminSupabaseConnection();
  if (!conn) {
    return {
      supabaseConfigured: false,
      rlsMode: null,
      stats: EMPTY_STATS,
      restaurants: [],
      orders: [],
      activeOrders: [],
      supportTickets: [],
      error: "Supabase URL/keys missing in admin/.env.local.",
    };
  }

  const { client, mode } = conn;
  const [restRes, menuRes, ordersRes] = await Promise.all([
    client
      .from("restaurants")
      .select(
        "id, owner_id, name, area, cuisine, fssai_number, upi_id, phone, is_verified, is_open, created_at"
      )
      .order("created_at", { ascending: false }),
    client
      .from("menu_items")
      .select("id, restaurant_id, is_available"),
    client
      .from("orders")
      .select(
        "id, restaurant_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, created_at"
      )
      .order("created_at", { ascending: false }),
  ]);

  const queryError =
    restRes.error?.message || menuRes.error?.message || ordersRes.error?.message;
  if (queryError) {
    return {
      supabaseConfigured: true,
      rlsMode: mode,
      stats: EMPTY_STATS,
      restaurants: [],
      orders: [],
      activeOrders: [],
      supportTickets: [],
      error: queryError,
    };
  }

  const rawRestaurants = restRes.data ?? [];
  const rawMenus = menuRes.data ?? [];
  const rawOrders = ordersRes.data ?? [];

  const menuTotals = new Map<string, { total: number; available: number }>();
  for (const m of rawMenus) {
    const cur = menuTotals.get(m.restaurant_id) ?? { total: 0, available: 0 };
    cur.total += 1;
    if (m.is_available) cur.available += 1;
    menuTotals.set(m.restaurant_id, cur);
  }

  const orderTotals = new Map<string, number>();
  for (const o of rawOrders) {
    orderTotals.set(o.restaurant_id, (orderTotals.get(o.restaurant_id) ?? 0) + 1);
  }

  const restaurantLookup = new Map<string, { name: string; area: string }>();
  const restaurants: AdminRestaurantRow[] = rawRestaurants.map((r) => {
    restaurantLookup.set(r.id, { name: r.name, area: r.area });
    const counts = menuTotals.get(r.id) ?? { total: 0, available: 0 };
    return {
      ...r,
      menuCount: counts.total,
      availableMenuCount: counts.available,
      orderCount: orderTotals.get(r.id) ?? 0,
    };
  });

  const orders: AdminOrderRow[] = rawOrders.map((o) => {
    const rest = restaurantLookup.get(o.restaurant_id);
    const rawItems = Array.isArray(o.items)
      ? (o.items as Array<AdminOrderItemSummary & { _nb_meta?: { order_status?: string } }>)
      : [];
    const embeddedOrderStatus = rawItems[0]?._nb_meta?.order_status;
    const isCancelled =
      o.status === "cancelled" ||
      embeddedOrderStatus?.toUpperCase() === "CANCELLED";
    const items: AdminOrderItemSummary[] = rawItems.map((entry) => {
      const copy = { ...entry };
      delete copy._nb_meta;
      return copy;
    });
    return {
      id: o.id,
      restaurant_id: o.restaurant_id,
      restaurant_name: rest?.name ?? "Chennai Kitchen",
      restaurant_area: rest?.area ?? "Chennai",
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      delivery_address: o.delivery_address,
      items,
      food_total: Number(o.food_total ?? 0),
      platform_fee: Number(o.platform_fee ?? 15),
      grand_total: Number(o.grand_total ?? 0),
      status: isCancelled ? "cancelled" : String(o.status ?? "new"),
      created_at: o.created_at,
    };
  });

  const nonCancelledOrders = orders.filter((o) => o.status !== "cancelled");
  const activeOrders = orders.filter(
    (o) => o.status !== "delivered" && o.status !== "cancelled"
  );
  const deliveredCount = orders.filter((o) => o.status === "delivered").length;
  const gmv = nonCancelledOrders.reduce((s, o) => s + o.grand_total, 0);
  const platformFees = nonCancelledOrders.reduce((s, o) => s + o.platform_fee, 0);
  const savings = nonCancelledOrders.reduce(
    (s, o) => s + Math.max(0, Math.round(o.food_total * 0.25)),
    0
  );

  let supportTickets: AdminSupportTicketRow[] = [];
  if (mode === "service_role") {
    try {
      const ticketsRes = await client
        .from("support_tickets")
        .select(
          "id, ticket_code, order_id, customer_name, customer_phone, category, preferred_resolution, priority, language, summary, status, admin_notes, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(50);
      if (!ticketsRes.error && Array.isArray(ticketsRes.data)) {
        supportTickets = ticketsRes.data as AdminSupportTicketRow[];
      }
    } catch {
      // Tolerate missing migration 003 gracefully
    }
  }

  return {
    supabaseConfigured: true,
    rlsMode: mode,
    stats: {
      gmv,
      platformFees,
      savings,
      orderCount: orders.length,
      activeDeliveries: activeOrders.length,
      deliveredCount,
      restaurantCount: restaurants.length,
      openRestaurantCount: restaurants.filter((r) => r.is_open).length,
      verifiedRestaurantCount: restaurants.filter((r) => r.is_verified).length,
      menuItemCount: rawMenus.length,
      openSupportTickets: supportTickets.filter((t) => t.status !== "resolved")
        .length,
    },
    restaurants,
    orders,
    activeOrders,
    supportTickets,
  };
}

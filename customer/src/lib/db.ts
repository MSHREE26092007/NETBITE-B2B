import { kitchenLocation } from "./kitchen-location";
import { distanceKm } from "@/lib/geo";
import { getDemoStore, isDemoMode } from "@/lib/demo/data";
import { lookupOsmRestaurantById } from "@/lib/osm-discovery";
import { generateOtp, uid } from "@/lib/utils";
import type {
  Delivery,
  DeliveryProvider,
  DispatchStatus,
  MenuItem,
  Order,
  OrderStatus,
  Restaurant,
  User,
} from "@/lib/types";
import { createServiceClient } from "@/lib/supabase/admin";

export { isDemoMode };

// The original Supabase schema stores cuisine and area, without the newer map fields.
function publicRestaurant(row: Restaurant & { area?: string; cuisine?: string }): Restaurant {
  const { lat, lng } = kitchenLocation(row);
  return {
    id: row.id, name: row.name, is_open: row.is_open, lat, lng,
    cuisine_tags: row.cuisine_tags ?? [row.cuisine ?? "Chennai kitchen"],
    address: row.address ?? [row.area, "Chennai"].filter(Boolean).join(", "),
    avg_prep_mins: row.avg_prep_mins ?? 18, fssai_number: row.fssai_number,
    is_pure_veg: row.is_pure_veg, image_url: row.image_url,
    rating: row.rating, rating_count: row.rating_count,
  };
}

function enrichRestaurant(r: Restaurant, menu: MenuItem[]): Restaurant {
  if (menu.length === 0) return r;
  const available = menu.filter((m) => m.is_available);
  const prices = available.map((m) => Number(m.offline_price));
  const minPrice = prices.length > 0 ? Math.min(...prices) : undefined;
  const isPureVeg =
    r.is_pure_veg ?? (available.length > 0 && available.every((m) => m.is_veg));
  const popularDishes =
    r.popular_dishes ?? available.slice(0, 6).map((m) => m.name);
  const pocketDeals =
    r.pocket_deals ??
    available
      .filter((m) => Number(m.offline_price) <= 149)
      .slice(0, 3)
      .map((m) => ({
        id: m.id,
        name: m.name,
        price: Number(m.offline_price),
        image_url: m.image_url,
        is_veg: m.is_veg,
      }));
  return {
    ...r,
    min_price: r.min_price ?? minPrice,
    is_pure_veg: isPureVeg,
    popular_dishes: popularDishes,
    pocket_deals: pocketDeals,
  };
}

export async function listRestaurantsNear(
  lat: number,
  lng: number,
  radiusKm = 5
): Promise<Restaurant[]> {
  if (isDemoMode()) {
    const store = getDemoStore();
    return store.restaurants
      .filter((r) => r.is_open)
      .map((r) => {
        const menu = store.menuItems.filter((m) => m.restaurant_id === r.id);
        return enrichRestaurant(
          {
            ...r,
            distance_km:
              Math.round(distanceKm(lat, lng, r.lat, r.lng) * 100) / 100,
          },
          menu
        );
      })
      .filter((r) => (r.distance_km ?? 99) <= radiusKm)
      .sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0));
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase.from("restaurants").select("*").eq("is_open", true).eq("is_verified", true);
  if (error) throw error;

  return ((data ?? []) as Restaurant[]).map(publicRestaurant)
    .map((r) => ({
      ...r,
      distance_km: Math.round(distanceKm(lat, lng, r.lat, r.lng) * 100) / 100,
    }))
    .filter((r) => (r.distance_km ?? 99) <= radiusKm)
    .sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0));
}

export async function getRestaurant(id: string): Promise<Restaurant | null> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const local = store.restaurants.find((r) => r.id === id);
    if (local) {
      const menu = store.menuItems.filter((m) => m.restaurant_id === local.id);
      return enrichRestaurant(local, menu);
    }
    if (id.startsWith("osm-")) {
      const found = await lookupOsmRestaurantById(id);
      return found?.restaurant ?? null;
    }
    return null;
  }
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data.is_verified === false ? null : publicRestaurant(data as Restaurant);
  if (id.startsWith("osm-")) {
    const found = await lookupOsmRestaurantById(id);
    return found?.restaurant ?? null;
  }
  return null;
}

export async function listMenu(restaurantId: string): Promise<MenuItem[]> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const local = store.menuItems.filter((m) => m.restaurant_id === restaurantId);
    if (local.length > 0) return local;
    if (restaurantId.startsWith("osm-")) {
      const found = await lookupOsmRestaurantById(restaurantId);
      return found?.menu ?? [];
    }
    return [];
  }
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("menu_items")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .order("category");
  if (error) throw error;
  const rows = (data ?? []) as MenuItem[];
  if (rows.length === 0 && restaurantId.startsWith("osm-")) {
    const found = await lookupOsmRestaurantById(restaurantId);
    return found?.menu ?? [];
  }
  return rows;
}

export async function upsertMenuItem(
  item: Partial<MenuItem> & { restaurant_id: string; name: string; offline_price: number }
): Promise<MenuItem> {
  if (isDemoMode()) {
    const store = getDemoStore();
    if (
      item.restaurant_id.startsWith("osm-") &&
      store.osmRestaurants[item.restaurant_id] &&
      !store.restaurants.some((r) => r.id === item.restaurant_id)
    ) {
      store.restaurants.push({
        ...store.osmRestaurants[item.restaurant_id],
        source: "partner",
      });
    }
    if (item.id) {
      const idx = store.menuItems.findIndex((m) => m.id === item.id);
      if (idx >= 0) {
        store.menuItems[idx] = { ...store.menuItems[idx], ...item } as MenuItem;
        return store.menuItems[idx];
      }
    }
    const created: MenuItem = {
      id: uid("mi"),
      restaurant_id: item.restaurant_id,
      name: item.name,
      description: item.description ?? "",
      category: item.category ?? "Mains",
      offline_price: item.offline_price,
      is_veg: item.is_veg ?? true,
      is_available: item.is_available ?? true,
      prep_mins: item.prep_mins ?? 15,
    };
    store.menuItems.push(created);
    return created;
  }

  const supabase = createServiceClient();
  if (item.id) {
    const { data, error } = await supabase
      .from("menu_items")
      .update(item)
      .eq("id", item.id)
      .select()
      .single();
    if (error) throw error;
    return data as MenuItem;
  }
  const { data, error } = await supabase.from("menu_items").insert(item).select().single();
  if (error) throw error;
  return data as MenuItem;
}

export async function createOrder(
  input: Omit<Order, "id" | "pickup_otp" | "created_at" | "updated_at" | "order_status"> & {
    order_status?: OrderStatus;
    customer_name?: string;
    customer_phone?: string;
    delivery_address?: string;
    food_total?: number;
  }
): Promise<Order> {
  const pickup_otp = generateOtp();

  if (isDemoMode()) {
    const order: Order = {
      ...input,
      id: uid("ord"),
      order_status: input.order_status ?? "ORDER_PLACED",
      pickup_otp,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    getDemoStore().orders.unshift(order);
    return order;
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .insert({
      ...input,
      food_total: input.item_total,
      status: "new",
      customer_name: input.customer_name ?? "Customer",
      customer_phone: input.customer_phone ?? "",
      delivery_address: input.delivery_address ?? input.drop_address.line1,
      pickup_otp,
      order_status: input.order_status ?? "ORDER_PLACED",
    })
    .select()
    .single();
  if (error) throw error;
  return data as Order;
}

export async function getOrder(id: string): Promise<Order | null> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const order = store.orders.find((o) => o.id === id);
    if (!order) return null;
    const restaurant =
      store.restaurants.find((r) => r.id === order.restaurant_id) ??
      store.osmRestaurants[order.restaurant_id];
    const delivery = store.deliveries.find((d) => d.order_id === id) ?? null;
    return { ...order, restaurant, delivery };
  }

  const supabase = createServiceClient();
  const read = (columns: string) => supabase.from("orders").select(columns).eq("id", id).maybeSingle<Order>();
  let result = await read("*, restaurant:restaurants(name,area), delivery:deliveries(*)");
  if (result.error?.code === "PGRST200") {
    result = await read("*, restaurant:restaurants(name,area)");
  }
  const { data, error } = result;
  if (error) throw error;
  if (!data) return null;
  const row = data as Order & { delivery?: Delivery | Delivery[] | null };
  return {
    ...row,
    delivery: Array.isArray(row.delivery) ? row.delivery[0] ?? null : row.delivery ?? null,
  };
}

export async function listOrders(filters?: {
  restaurantId?: string;
  customerId?: string;
}): Promise<Order[]> {
  if (isDemoMode()) {
    let orders = [...getDemoStore().orders];
    if (filters?.restaurantId) {
      orders = orders.filter((o) => o.restaurant_id === filters.restaurantId);
    }
    if (filters?.customerId) {
      orders = orders.filter((o) => o.customer_id === filters.customerId);
    }
    return orders.map((o) => {
      const store = getDemoStore();
      const restaurant =
        store.restaurants.find((r) => r.id === o.restaurant_id) ??
        store.osmRestaurants[o.restaurant_id];
      const delivery = store.deliveries.find((d) => d.order_id === o.id) ?? null;
      return { ...o, restaurant, delivery };
    });
  }

  const supabase = createServiceClient();
  const read = (columns: string) => {
    let q = supabase.from("orders").select(columns).order("created_at", { ascending: false });
    if (filters?.restaurantId) q = q.eq("restaurant_id", filters.restaurantId);
    if (filters?.customerId) q = q.eq("customer_id", filters.customerId);
    return q.overrideTypes<Order[], { merge: false }>();
  };
  let result = await read("*, restaurant:restaurants(name,area), delivery:deliveries(*)");
  if (result.error?.code === "PGRST200") result = await read("*, restaurant:restaurants(name,area)");
  const { data, error } = result;
  if (error) throw error;
  return ((data ?? []) as (Order & { delivery?: Delivery | Delivery[] | null })[]).map(
    (row) => ({
      ...row,
      delivery: Array.isArray(row.delivery)
        ? row.delivery[0] ?? null
        : row.delivery ?? null,
    })
  );
}

export async function updateOrderStatus(
  id: string,
  patch: Partial<
    Pick<
      Order,
      | "order_status"
      | "payment_status"
      | "razorpay_order_id"
      | "razorpay_payment_id"
      | "prep_mins"
      | "pickup_otp"
    >
  >
): Promise<Order> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const idx = store.orders.findIndex((o) => o.id === id);
    if (idx < 0) throw new Error("Order not found");
    store.orders[idx] = {
      ...store.orders[idx],
      ...patch,
      updated_at: new Date().toISOString(),
    };
    return store.orders[idx];
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .update(patch)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as Order;
}

export async function upsertDelivery(
  input: Partial<Delivery> & { order_id: string; provider: DeliveryProvider }
): Promise<Delivery> {
  if (isDemoMode()) {
    const store = getDemoStore();
    const existing = store.deliveries.findIndex((d) => d.order_id === input.order_id);
    if (existing >= 0) {
      store.deliveries[existing] = {
        ...store.deliveries[existing],
        ...input,
        updated_at: new Date().toISOString(),
      } as Delivery;
      return store.deliveries[existing];
    }
    const created: Delivery = {
      id: uid("del"),
      order_id: input.order_id,
      provider: input.provider,
      external_tracking_id: input.external_tracking_id ?? null,
      rider_name: input.rider_name ?? null,
      rider_phone: input.rider_phone ?? null,
      tracking_url: input.tracking_url ?? null,
      dispatch_status: (input.dispatch_status as DispatchStatus) ?? "pending",
      estimated_fee: input.estimated_fee ?? null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.deliveries.push(created);
    return created;
  }

  const supabase = createServiceClient();
  const { data: existing } = await supabase
    .from("deliveries")
    .select("id")
    .eq("order_id", input.order_id)
    .maybeSingle();

  if (existing?.id) {
    const { data, error } = await supabase
      .from("deliveries")
      .update(input)
      .eq("id", existing.id)
      .select()
      .single();
    if (error) throw error;
    return data as Delivery;
  }

  const { data, error } = await supabase.from("deliveries").insert(input).select().single();
  if (error) throw error;
  return data as Delivery;
}

export async function createRestaurant(
  input: Omit<Restaurant, "id" | "created_at" | "updated_at">
): Promise<Restaurant> {
  if (isDemoMode()) {
    const created: Restaurant = {
      ...input,
      id: uid("rest"),
      commission_rate: 0,
    };
    getDemoStore().restaurants.push(created);
    return created;
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("restaurants")
    .insert({ ...input, commission_rate: 0 })
    .select()
    .single();
  if (error) throw error;
  return data as Restaurant;
}

export async function listAllRestaurants(): Promise<Restaurant[]> {
  if (isDemoMode()) return [...getDemoStore().restaurants];
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("restaurants").select("*").eq("is_verified", true).eq("is_open", true).order("name");
  if (error) throw error;
  return ((data ?? []) as Restaurant[]).map(publicRestaurant);
}

export async function getPartnerRestaurant(ownerId?: string): Promise<Restaurant | null> {
  if (isDemoMode()) {
    // Default first partner restaurant for demo
    return (
      getDemoStore().restaurants.find((r) => r.owner_id === ownerId) ??
      getDemoStore().restaurants[0] ??
      null
    );
  }
  const supabase = createServiceClient();
  let q = supabase.from("restaurants").select("*").limit(1);
  if (ownerId) q = q.eq("owner_id", ownerId);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data as Restaurant | null;
}

export async function getUsers(): Promise<User[]> {
  if (isDemoMode()) return [...getDemoStore().users];
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("users").select("*");
  if (error) throw error;
  return (data ?? []) as User[];
}

export async function platformStats() {
  const orders = await listOrders();
  const paid = orders.filter((o) => o.payment_status === "paid");
  const gmv = paid.reduce((s, o) => s + Number(o.grand_total), 0);
  const savings = paid.reduce((s, o) => s + Number(o.estimated_savings ?? 0), 0);
  const active = orders.filter(
    (o) =>
      !["DELIVERED", "CANCELLED"].includes(o.order_status) && o.payment_status === "paid"
  );
  return {
    gmv,
    savings,
    orderCount: paid.length,
    activeDeliveries: active.length,
    restaurantCount: (await listAllRestaurants()).length,
  };
}

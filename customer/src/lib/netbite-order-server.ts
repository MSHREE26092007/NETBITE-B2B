import { CHENNAI_ZONES } from "@/lib/netbite-data";
import {
  BONDABITES_KITCHEN,
  BONDABITES_LIVE_KITCHEN_UUID,
  resolveBuilderCatalogItem,
} from "@/lib/snack-builder-data";
import { createServiceClient } from "@/lib/supabase/admin";
import { unpackOrderRowMetadata } from "@/lib/order-meta";
import type {
  Delivery,
  Order,
  OrderStatus,
  PaymentStatus,
  Restaurant,
} from "@/lib/types";

export interface ServerPricedOrderItem {
  menu_item_id: string;
  name: string;
  offline_price: number;
  quantity: number;
  is_veg: boolean;
}

export interface ResolvedOrderRestaurant {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  isBuilderKitchen: boolean;
}

export function isSchemaColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code ?? "");
  const message = String((error as { message?: unknown }).message ?? "");
  return (
    code === "PGRST204" ||
    code === "42703" ||
    message.includes("schema cache") ||
    message.includes("Could not find the")
  );
}

export function isSchemaRelationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code ?? "");
  const message = String((error as { message?: unknown }).message ?? "");
  return (
    code === "PGRST205" ||
    code === "PGRST200" ||
    code === "42P01" ||
    message.includes("relationship") ||
    message.includes("schema cache") ||
    message.includes("Could not find the")
  );
}

const DB_STATUS_TO_ORDER_STATUS: Record<string, OrderStatus> = {
  new: "ORDER_PLACED",
  accepted: "RESTAURANT_ACCEPTED",
  preparing: "PREPARING",
  ready: "RIDER_ASSIGNED",
  picked_up: "PICKED_UP",
  delivered: "DELIVERED",
  cancelled: "CANCELLED",
};

export function normalizeDbRestaurant(raw: unknown): Restaurant {
  const row = (raw ?? {}) as Record<string, unknown>;
  const area = typeof row.area === "string" ? row.area : "OMR";
  const coords = zoneCoordsForArea(area);
  const lat =
    typeof row.lat === "number" && Number.isFinite(row.lat) && row.lat !== 0
      ? row.lat
      : coords.lat;
  const lng =
    typeof row.lng === "number" && Number.isFinite(row.lng) && row.lng !== 0
      ? row.lng
      : coords.lng;
  const cuisine = typeof row.cuisine === "string" ? row.cuisine : "Kitchen";
  const cuisineTags =
    Array.isArray(row.cuisine_tags) && row.cuisine_tags.length > 0
      ? (row.cuisine_tags as string[])
      : [cuisine];
  return {
    ...(row as unknown as Restaurant),
    lat,
    lng,
    avg_prep_mins:
      typeof row.avg_prep_mins === "number" ? row.avg_prep_mins : 18,
    address:
      typeof row.address === "string" && row.address.trim()
        ? row.address
        : `${area}, Chennai`,
    cuisine_tags: cuisineTags,
    commission_rate: 0,
  };
}

export function normalizeDbOrder(raw: unknown): Order {
  const row = (raw ?? {}) as Record<string, unknown>;
  const unpacked = unpackOrderRowMetadata<Order["items"][number]>(row);
  const foodTotal = Number(row.item_total ?? row.food_total ?? 0);
  const platformFee = Number(row.platform_fee ?? 15);
  const grandTotal = Number(row.grand_total ?? foodTotal + platformFee);
  const deliveryFee =
    typeof unpacked.meta.delivery_fee === "number"
      ? unpacked.meta.delivery_fee
      : Math.max(0, Math.round(grandTotal - foodTotal - platformFee));
  const rawStatus = typeof row.status === "string" ? row.status : "new";
  const orderStatus =
    typeof unpacked.meta.order_status === "string" && unpacked.meta.order_status
      ? (unpacked.meta.order_status as OrderStatus)
      : (DB_STATUS_TO_ORDER_STATUS[rawStatus] ?? "ORDER_PLACED");
  const rawDelivery = row.delivery;
  const normalizedDelivery = (
    Array.isArray(rawDelivery) ? (rawDelivery[0] ?? null) : (rawDelivery ?? null)
  ) as Delivery | null;
  const rawRest = row.restaurant;
  const normalizedRest =
    rawRest && typeof rawRest === "object"
      ? normalizeDbRestaurant(rawRest)
      : undefined;

  return {
    ...(row as unknown as Order),
    items: unpacked.items,
    item_total: foodTotal,
    gst_amount: Number(row.gst_amount ?? unpacked.meta.gst_amount ?? 0),
    delivery_fee: deliveryFee,
    platform_fee: platformFee,
    grand_total: grandTotal,
    payment_method: unpacked.meta.payment_method ?? "upi_delivery",
    payment_status: (unpacked.meta.payment_status ?? "pending") as PaymentStatus,
    prep_mins:
      typeof unpacked.meta.prep_mins === "number" && unpacked.meta.prep_mins > 0
        ? unpacked.meta.prep_mins
        : 15,
    accepted_at: unpacked.meta.accepted_at ?? null,
    order_status: orderStatus,
    ...(unpacked.meta.cancelled_at ? { cancelled_at: unpacked.meta.cancelled_at } : {}),
    ...(unpacked.meta.cancel_reason ? { cancel_reason: unpacked.meta.cancel_reason } : {}),
    drop_address: (row.drop_address as Order["drop_address"]) ?? {
      line1: String(row.delivery_address ?? ""),
      area: "",
      city: "Chennai",
      lat: Number(row.customer_lat ?? 12.9369),
      lng: Number(row.customer_lng ?? 80.2367),
    },
    restaurant: normalizedRest,
    delivery: normalizedDelivery,
  };
}

export function zoneCoordsForArea(area: string | null | undefined): {
  lat: number;
  lng: number;
} {
  const match = CHENNAI_ZONES.find(
    (z) => z.label.toLowerCase() === String(area ?? "").toLowerCase()
  );
  return match
    ? { lat: match.lat, lng: match.lng }
    : { lat: BONDABITES_KITCHEN.lat, lng: BONDABITES_KITCHEN.lng };
}

/** Resolves any checkout restaurant ID (including `nb-bondabites-kitchen`) to a persisted Supabase row. */
export async function resolveOrderRestaurant(
  service: ReturnType<typeof createServiceClient>,
  requestedRestaurantId: string
): Promise<ResolvedOrderRestaurant | null> {
  const isBuilderKitchen =
    requestedRestaurantId === BONDABITES_KITCHEN.id ||
    requestedRestaurantId === BONDABITES_LIVE_KITCHEN_UUID;

  if (isBuilderKitchen) {
    const { data: existingById, error: byIdErr } = await service
      .from("restaurants")
      .select("id, name, area, is_open")
      .eq("id", BONDABITES_LIVE_KITCHEN_UUID)
      .maybeSingle();
    if (byIdErr) throw byIdErr;
    if (existingById) {
      if (!existingById.is_open) return null;
      const coords = zoneCoordsForArea(existingById.area);
      return {
        id: existingById.id,
        name: existingById.name,
        area: existingById.area,
        lat: coords.lat,
        lng: coords.lng,
        isBuilderKitchen: true,
      };
    }

    const { data: byName, error: byNameErr } = await service
      .from("restaurants")
      .select("id, name, area, is_open")
      .ilike("name", "NetBite Live Kitchen%")
      .limit(1)
      .maybeSingle();
    if (byNameErr) throw byNameErr;
    if (byName) {
      if (!byName.is_open) return null;
      const coords = zoneCoordsForArea(byName.area);
      return {
        id: byName.id,
        name: byName.name,
        area: byName.area,
        lat: coords.lat,
        lng: coords.lng,
        isBuilderKitchen: true,
      };
    }

    const { data: usersPage } = await service.auth.admin.listUsers({
      perPage: 1,
      page: 1,
    });
    const fallbackOwnerId = usersPage?.users?.[0]?.id;
    if (!fallbackOwnerId) return null;

    const { data: created, error: createErr } = await service
      .from("restaurants")
      .upsert(
        {
          id: BONDABITES_LIVE_KITCHEN_UUID,
          owner_id: fallbackOwnerId,
          name: BONDABITES_KITCHEN.name,
          area: "OMR",
          cuisine: "Breakfast · Meals · Biryani · Tawa · Snacks",
          fssai_number: "12425008001515",
          upi_id: "netbite.live@okicici",
          phone: "9840015000",
          is_verified: true,
          is_open: true,
        },
        { onConflict: "id" }
      )
      .select("id, name, area, is_open")
      .single();
    if (createErr || !created) throw createErr ?? new Error("Could not provision live kitchen");
    return {
      id: created.id,
      name: created.name,
      area: created.area,
      lat: BONDABITES_KITCHEN.lat,
      lng: BONDABITES_KITCHEN.lng,
      isBuilderKitchen: true,
    };
  }

  const { data: restaurant, error } = await service
    .from("restaurants")
    .select("id, name, area, is_open")
    .eq("id", requestedRestaurantId)
    .maybeSingle();
  if (error) throw error;
  if (!restaurant || !restaurant.is_open) return null;

  const coords = zoneCoordsForArea(restaurant.area);
  return {
    id: restaurant.id,
    name: restaurant.name,
    area: restaurant.area,
    lat: coords.lat,
    lng: coords.lng,
    isBuilderKitchen: false,
  };
}

/** Validates and computes authoritative prices for requested items using builder catalog + DB menu_items. */
export async function resolveServerOrderItems(
  service: ReturnType<typeof createServiceClient>,
  restaurantId: string,
  allowBuilderCatalog: boolean,
  requested: Array<{ menu_item_id?: unknown; quantity?: unknown }>
): Promise<ServerPricedOrderItem[] | null> {
  if (
    requested.some(
      (item) =>
        !item ||
        typeof item.menu_item_id !== "string" ||
        !Number.isInteger(item.quantity) ||
        (item.quantity as number) < 1 ||
        (item.quantity as number) > 20
    )
  ) {
    return null;
  }

  const normalizedReq = requested as Array<{
    menu_item_id: string;
    quantity: number;
  }>;

  const unresolvedIds = Array.from(
    new Set(
      normalizedReq
        .filter(
          (i) => !(allowBuilderCatalog && resolveBuilderCatalogItem(i.menu_item_id))
        )
        .map((i) => i.menu_item_id)
    )
  );

  const dbMenuById = new Map<
    string,
    {
      id: string;
      name: string;
      offline_price: number;
      is_veg: boolean;
      is_available: boolean;
    }
  >();

  const uuidOnlyIds = unresolvedIds.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
  );
  if (uuidOnlyIds.length > 0) {
    const { data: menuItems, error: menuError } = await service
      .from("menu_items")
      .select("id, name, offline_price, is_veg, is_available")
      .eq("restaurant_id", restaurantId)
      .in("id", uuidOnlyIds);
    if (menuError) throw menuError;
    for (const row of menuItems ?? []) {
      dbMenuById.set(row.id, {
        id: row.id,
        name: row.name,
        offline_price: Number(row.offline_price),
        is_veg: Boolean(row.is_veg),
        is_available: Boolean(row.is_available),
      });
    }
  }

  const priced: ServerPricedOrderItem[] = [];
  for (const item of normalizedReq) {
    const builderResolved = allowBuilderCatalog
      ? resolveBuilderCatalogItem(item.menu_item_id)
      : null;
    if (builderResolved) {
      priced.push({
        menu_item_id: builderResolved.menu_item_id,
        name: builderResolved.name,
        offline_price: builderResolved.offline_price,
        quantity: item.quantity,
        is_veg: builderResolved.is_veg,
      });
      continue;
    }
    const dbItem = dbMenuById.get(item.menu_item_id);
    if (!dbItem || !dbItem.is_available) return null;
    priced.push({
      menu_item_id: dbItem.id,
      name: dbItem.name,
      offline_price: dbItem.offline_price,
      quantity: item.quantity,
      is_veg: dbItem.is_veg,
    });
  }

  return priced;
}

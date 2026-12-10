import { NextRequest, NextResponse } from "next/server";
import { createOrder, getRestaurant, isDemoMode, listMenu, listOrders } from "@/lib/db";
import { buildBill, calcDeliveryFee } from "@/lib/pricing";
import { getRoadRoute } from "@/lib/road-routing";
import { createServiceClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  setOrderAccessCookie,
  isRestaurantOwner,
  isSameOriginMutation,
  verifyDeliveryQuote,
} from "@/lib/order-access";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  resolveOrderRestaurant,
  resolveServerOrderItems,
} from "@/lib/netbite-order-server";
import {
  BONDABITES_KITCHEN,
  isLiveKitchenRestaurantId,
  resolveBuilderCatalogItem,
} from "@/lib/snack-builder-data";
import type { Address, OrderItem } from "@/lib/types";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const restaurantId = searchParams.get("restaurantId") ?? undefined;
    if (!restaurantId || !(await isRestaurantOwner(restaurantId))) {
      return NextResponse.json({ error: "Restaurant authorization required" }, { status: 403 });
    }
    const orders = await listOrders({ restaurantId });
    return NextResponse.json({ orders });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to list orders" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }
    const body = await req.json() as Record<string, unknown>;
    const {
      restaurant_id,
      items,
      drop_address,
      prep_mins,
      customer_name,
      customer_phone,
      payment_method,
      delivery_quote_token,
    } = body as {
      restaurant_id?: string;
      items?: OrderItem[];
      drop_address?: Address;
      prep_mins?: number;
      customer_name?: string;
      customer_phone?: string;
      payment_method?: "razorpay" | "upi_delivery" | "cod";
      delivery_quote_token?: string;
    };
    const safePaymentMethod =
      payment_method === "upi_delivery" || payment_method === "cod"
        ? payment_method
        : "razorpay";
    const normalizedPhone =
      typeof customer_phone === "string" ? normalizeIndianPhone(customer_phone) : null;

    if (
      typeof restaurant_id !== "string" ||
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 50 ||
      !drop_address ||
      typeof drop_address.line1 !== "string" ||
      typeof drop_address.area !== "string" ||
      typeof drop_address.city !== "string" ||
      typeof customer_name !== "string" ||
      customer_name.trim().length < 2 ||
      customer_name.trim().length > 80 ||
      !normalizedPhone ||
      !Number.isFinite(drop_address.lat) ||
      !Number.isFinite(drop_address.lng) ||
      Math.abs(drop_address.lat) > 90 ||
      Math.abs(drop_address.lng) > 180
    ) {
      return NextResponse.json({ error: "Invalid order payload" }, { status: 400 });
    }

    const serverSupabase = await createServerSupabase();
    const { data: userData } = serverSupabase
      ? await serverSupabase.auth.getUser()
      : { data: { user: null } };
    if (!userData.user) {
      return NextResponse.json(
        { error: "Please sign in or create an account before placing an order." },
        { status: 401 }
      );
    }
    const customerId = userData.user.id;

    const isLiveKitchen = isLiveKitchenRestaurantId(restaurant_id);
    let resolvedRestaurantId = restaurant_id;
    let restaurantLat = BONDABITES_KITCHEN.lat;
    let restaurantLng = BONDABITES_KITCHEN.lng;
    let restaurantPrepMins = 15;
    let pricedItems: OrderItem[] = [];

    if (isLiveKitchen && !isDemoMode()) {
      const service = createServiceClient();
      const resolvedRest = await resolveOrderRestaurant(service, restaurant_id);
      if (!resolvedRest) {
        return NextResponse.json({ error: "Restaurant is unavailable" }, { status: 404 });
      }
      const serverPriced = await resolveServerOrderItems(
        service,
        resolvedRest.id,
        true,
        items
      );
      if (!serverPriced) {
        return NextResponse.json({ error: "Menu item is unavailable" }, { status: 400 });
      }
      resolvedRestaurantId = resolvedRest.id;
      restaurantLat = resolvedRest.lat;
      restaurantLng = resolvedRest.lng;
      pricedItems = serverPriced.map((it) => ({
        menu_item_id: it.menu_item_id,
        name: it.name,
        offline_price: it.offline_price,
        quantity: it.quantity,
        is_veg: it.is_veg,
      }));
    } else {
      const restaurant = await getRestaurant(restaurant_id);
      if ((!restaurant && !isLiveKitchen) || (restaurant && !restaurant.is_open)) {
        return NextResponse.json({ error: "Restaurant is unavailable" }, { status: 404 });
      }
      if (restaurant) {
        resolvedRestaurantId = restaurant.id;
        restaurantLat = restaurant.lat;
        restaurantLng = restaurant.lng;
        restaurantPrepMins = restaurant.avg_prep_mins;
      }

      const menu = restaurant ? await listMenu(restaurant.id) : [];
      const menuById = new Map(
        menu.filter((entry) => entry.is_available).map((entry) => [entry.id, entry])
      );
      for (const requested of items) {
        if (
          !requested ||
          typeof requested.menu_item_id !== "string" ||
          !Number.isInteger(requested.quantity) ||
          requested.quantity < 1 ||
          requested.quantity > 20
        ) {
          return NextResponse.json({ error: "Invalid order item" }, { status: 400 });
        }
        const builderItem = isLiveKitchen
          ? resolveBuilderCatalogItem(requested.menu_item_id)
          : null;
        if (builderItem) {
          pricedItems.push({
            menu_item_id: builderItem.menu_item_id,
            name: builderItem.name,
            offline_price: builderItem.offline_price,
            quantity: requested.quantity,
            is_veg: builderItem.is_veg,
          });
          continue;
        }
        const menuItem = menuById.get(requested.menu_item_id);
        if (!menuItem) {
          return NextResponse.json({ error: "Menu item is unavailable" }, { status: 400 });
        }
        pricedItems.push({
          menu_item_id: menuItem.id,
          name: menuItem.name,
          offline_price: Number(menuItem.offline_price),
          quantity: requested.quantity,
          is_veg: menuItem.is_veg,
        });
      }
    }

    const rawPrepMins = Number(prep_mins ?? restaurantPrepMins);
    const resolvedPrepMins = Math.max(
      10,
      Math.min(120, Math.round(Number.isFinite(rawPrepMins) && rawPrepMins > 0 ? rawPrepMins : 15))
    );
    const verifiedQuote = verifyDeliveryQuote(delivery_quote_token, {
      restaurantLat,
      restaurantLng,
      customerLat: drop_address.lat,
      customerLng: drop_address.lng,
    });
    const road = verifiedQuote
      ? null
      : await getRoadRoute(
          restaurantLat,
          restaurantLng,
          drop_address.lat,
          drop_address.lng
        );
    const resolvedDistanceKm = verifiedQuote ? verifiedQuote.distanceKm : road!.distanceKm;
    const resolvedDeliveryFee = verifiedQuote
      ? verifiedQuote.deliveryFee
      : calcDeliveryFee(road!.distanceKm);
    const resolvedRideEtaMins = verifiedQuote ? verifiedQuote.rideEtaMins : road!.rideMins;
    const bill = buildBill({
      items: pricedItems,
      restaurantLat,
      restaurantLng,
      customerLat: drop_address.lat,
      customerLng: drop_address.lng,
      prepMins: resolvedPrepMins,
      distanceKmOverride: resolvedDistanceKm,
      deliveryFeeOverride: resolvedDeliveryFee,
      etaMinsOverride: resolvedRideEtaMins + resolvedPrepMins,
    });

    const order = await createOrder({
      customer_id: customerId,
      customer_name: customer_name.trim(),
      customer_phone: normalizedPhone,
      delivery_address: [drop_address.line1, drop_address.area, drop_address.city]
        .filter(Boolean)
        .join(", "),
      restaurant_id: resolvedRestaurantId,
      items: pricedItems,
      item_total: bill.itemTotal,
      gst_amount: bill.gstAmount,
      delivery_fee: bill.deliveryFee,
      platform_fee: bill.platformFee,
      grand_total: bill.grandTotal,
      payment_status: "pending",
      drop_address,
      customer_lat: drop_address.lat,
      customer_lng: drop_address.lng,
      estimated_savings: bill.estimatedSavings,
      prep_mins: resolvedPrepMins,
      payment_method: safePaymentMethod,
    });

    await setOrderAccessCookie(order.id);
    const customerOrder = { ...order };
    delete (customerOrder as { pickup_otp?: unknown }).pickup_otp;
    return NextResponse.json({ order: customerOrder, bill });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}

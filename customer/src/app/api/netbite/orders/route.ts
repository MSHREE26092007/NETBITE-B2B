import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { setOrderAccessCookie, isSameOriginMutation } from "@/lib/order-access";
import { normalizeIndianPhone } from "@/lib/phone";
import { calcCourierFee, calcZoneDistanceKm, NETBITE_FLAT_PLATFORM_FEE } from "@/lib/netbite-data";
import {
  isSchemaColumnError,
  resolveOrderRestaurant,
  resolveServerOrderItems,
} from "@/lib/netbite-order-server";
import { packItemsWithOrderMeta } from "@/lib/order-meta";

type RequestedItem = {
  menu_item_id?: string;
  quantity?: number;
};

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }

    const body = (await req.json()) as {
      restaurant_id?: string;
      customer_name?: string;
      customer_phone?: string;
      delivery_address?: string;
      items?: RequestedItem[];
      customer_lat?: number;
      customer_lng?: number;
      payment_method?: "upi_delivery" | "cod";
      prep_mode?: "instant" | "standard";
      prep_mins?: number;
    };
    const phone = normalizeIndianPhone(body.customer_phone ?? "");
    if (
      !body.restaurant_id ||
      typeof body.customer_name !== "string" ||
      body.customer_name.trim().length < 2 ||
      body.customer_name.trim().length > 80 ||
      !phone ||
      typeof body.delivery_address !== "string" ||
      body.delivery_address.trim().length < 5 ||
      body.delivery_address.length > 500 ||
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      body.items.length > 50 ||
      !Number.isFinite(body.customer_lat) ||
      !Number.isFinite(body.customer_lng) ||
      Math.abs(body.customer_lat!) > 90 ||
      Math.abs(body.customer_lng!) > 180 ||
      (body.payment_method !== "upi_delivery" && body.payment_method !== "cod")
    ) {
      return NextResponse.json({ error: "Invalid order details" }, { status: 400 });
    }

    const serverSupabase = await createServerSupabase();
    const { data: authData } = serverSupabase
      ? await serverSupabase.auth.getUser()
      : { data: { user: null } };
    if (!authData.user) {
      return NextResponse.json(
        { error: "Please sign in or create an account before placing an order." },
        { status: 401 }
      );
    }
    const customerId = authData.user.id;

    const service = createServiceClient();
    const restaurant = await resolveOrderRestaurant(service, body.restaurant_id);
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant is unavailable" }, { status: 404 });
    }

    const items = await resolveServerOrderItems(
      service,
      restaurant.id,
      restaurant.isBuilderKitchen,
      body.items
    );
    if (!items) {
      return NextResponse.json({ error: "Invalid or unavailable menu item" }, { status: 409 });
    }

    const foodTotal = items.reduce((total, item) => total + item.offline_price * item.quantity, 0);
    if (foodTotal <= 0) {
      return NextResponse.json(
        { error: "Cart must include at least one paid menu item" },
        { status: 400 }
      );
    }

    const distance = calcZoneDistanceKm(
      restaurant.lat,
      restaurant.lng,
      body.customer_lat!,
      body.customer_lng!
    );
    const deliveryFee = calcCourierFee(distance);
    const grandTotal = foodTotal + NETBITE_FLAT_PLATFORM_FEE + deliveryFee;

    const rawPrepMins = Number(body.prep_mins ?? 15);
    const resolvedPrepMins = Math.max(
      10,
      Math.min(90, Math.round(Number.isFinite(rawPrepMins) && rawPrepMins > 0 ? rawPrepMins : 15))
    );
    const prepMode = "standard" as const;

    const packedItems = packItemsWithOrderMeta(items, {
      payment_method: body.payment_method,
      payment_status: "pending",
      prep_mins: resolvedPrepMins,
      prep_mode: prepMode,
      delivery_fee: deliveryFee,
      order_status: "ORDER_PLACED",
    });

    const basePayload = {
      restaurant_id: restaurant.id,
      customer_id: customerId,
      customer_name: body.customer_name.trim(),
      customer_phone: phone,
      delivery_address: body.delivery_address.trim(),
      items: packedItems,
      food_total: foodTotal,
      platform_fee: NETBITE_FLAT_PLATFORM_FEE,
      grand_total: grandTotal,
      status: "new",
    };

    const extendedPayload = {
      ...basePayload,
      item_total: foodTotal,
      gst_amount: 0,
      delivery_fee: deliveryFee,
      order_status: "ORDER_PLACED",
      payment_status: "pending",
      prep_mins: resolvedPrepMins,
      drop_address: {
        line1: body.delivery_address.trim(),
        area: "",
        city: "Chennai",
        lat: body.customer_lat,
        lng: body.customer_lng,
      },
      customer_lat: body.customer_lat,
      customer_lng: body.customer_lng,
      payment_method: body.payment_method,
    };

    const extendedSelectCols =
      "id, restaurant_id, customer_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, payment_method, payment_status, prep_mins, created_at";
    const baseSelectCols =
      "id, restaurant_id, customer_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, created_at";

    let { data: savedOrder, error: insertError } = await service
      .from("orders")
      .insert(extendedPayload)
      .select(extendedSelectCols)
      .single();

    if (insertError && isSchemaColumnError(insertError)) {
      const retry = await service
        .from("orders")
        .insert(basePayload)
        .select(baseSelectCols)
        .single();
      savedOrder = retry.data as typeof savedOrder;
      insertError = retry.error;
    }

    if (insertError || !savedOrder) throw insertError ?? new Error("Insert returned no row");

    await setOrderAccessCookie(savedOrder.id);
    return NextResponse.json({
      order: {
        ...savedOrder,
        items,
        delivery_fee: deliveryFee,
        payment_method: body.payment_method,
        payment_status: "pending",
        prep_mode: prepMode,
        prep_mins: resolvedPrepMins,
      },
    });
  } catch (error) {
    console.error("[netbite/orders] failed to create order:", error);
    return NextResponse.json({ error: "Could not create order" }, { status: 500 });
  }
}

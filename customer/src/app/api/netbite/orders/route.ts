import { configuredDish, kitchenLocation } from "@/lib/kitchen-checkout";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { hasOrderAccess, setOrderAccessCookie, isSameOriginMutation } from "@/lib/order-access";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  calcCourierFee,
  calcZoneDistanceKm,
  NETBITE_FLAT_PLATFORM_FEE,
} from "@/lib/netbite-data";

type RequestedItem = {
  menu_item_id?: string;
  quantity?: number;
};

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json(
        { error: "Cross-origin request rejected" },
        { status: 403 },
      );
    }

    const body = (await req.json()) as {
      restaurant_id?: string;
      customer_name?: string;
      customer_phone?: string;
      delivery_address?: string;
      items?: RequestedItem[];
      expected_total?: number;
      customer_lat?: number;
      customer_lng?: number;
      payment_method?: "upi_delivery" | "cod";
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
      return NextResponse.json(
        { error: "Invalid order details" },
        { status: 400 },
      );
    }

    const service = createServiceClient();
    const { data: restaurant, error: restaurantError } = await service
      .from("restaurants")
      .select("*")
      .eq("id", body.restaurant_id)
      .maybeSingle();
    if (restaurantError) throw restaurantError;
    if (
      !restaurant ||
      !restaurant.is_open ||
      restaurant.is_verified === false
    ) {
      return NextResponse.json(
        { error: "Restaurant is unavailable" },
        { status: 404 },
      );
    }

    const requestedIds = body.items.map((item) => item?.menu_item_id);
    if (
      new Set(requestedIds).size !== requestedIds.length ||
      requestedIds.some((id) => typeof id !== "string") ||
      body.items.some(
        (item) =>
          !Number.isInteger(item.quantity) ||
          item.quantity! < 1 ||
          item.quantity! > 20 || (item.menu_item_id === "bb-priority-speed-up" && item.quantity !== 1),
      )
    ) {
      return NextResponse.json(
        { error: "Invalid order items" },
        { status: 400 },
      );
    }
    const ids = (requestedIds as string[]).filter(
      (id) => !configuredDish(restaurant.id, id),
    );
    if (
      ids.some(
        (id) => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id),
      ) ||
      (!ids.length &&
        !requestedIds.some((id) => configuredDish(restaurant.id, id!)?.main))
    ) {
      return NextResponse.json(
        { error: "Choose an available main dish." },
        { status: 409 },
      );
    }
    const { data: menuItems, error: menuError } = ids.length
      ? await service
          .from("menu_items")
          .select(
            "id, restaurant_id, name, offline_price, is_veg, is_available",
          )
          .eq("restaurant_id", body.restaurant_id)
          .in("id", ids)
      : { data: [], error: null };
    if (menuError) throw menuError;
    const menuById = new Map((menuItems ?? []).map((item) => [item.id, item]));
    const pricedItems = body.items.map((item) => {
      const dish = configuredDish(restaurant.id, item.menu_item_id!);
      if (dish)
        return {
          menu_item_id: item.menu_item_id!,
          name: dish.name,
          offline_price: dish.offline_price,
          quantity: item.quantity!,
          is_veg: dish.is_veg,
        };
      const menuItem = menuById.get(item.menu_item_id!);
      if (!menuItem || !menuItem.is_available) return null;
      return {
        menu_item_id: menuItem.id,
        name: menuItem.name,
        offline_price: Number(menuItem.offline_price),
        quantity: item.quantity!,
        is_veg: Boolean(menuItem.is_veg),
      };
    });
    if (pricedItems.some((item) => item === null)) {
      return NextResponse.json(
        { error: "A menu item is unavailable" },
        { status: 409 },
      );
    }

    const items = pricedItems.filter(
      (item): item is NonNullable<typeof item> => item !== null,
    );
    const foodTotal = items.reduce(
      (total, item) => total + item.offline_price * item.quantity,
      0,
    );
    const location = kitchenLocation(restaurant);
    const distance = calcZoneDistanceKm(
      location.lat,
      location.lng,
      body.customer_lat!,
      body.customer_lng!,
    );
    const deliveryFee = calcCourierFee(distance);
    const grandTotal = foodTotal + NETBITE_FLAT_PLATFORM_FEE + deliveryFee;

    if (body.expected_total != null && Math.round(body.expected_total * 100) !== Math.round(grandTotal * 100)) {
      return NextResponse.json({ error: "Prices changed. Please review the latest menu and rebuild your cart." }, { status: 409 });
    }

    const serverSupabase = await createServerSupabase();
    const { data: authData } = serverSupabase
      ? await serverSupabase.auth.getUser()
      : { data: { user: null } };
    // Probe column support before writing. Never retry a possibly committed order.
    const probe = await service
      .from("orders")
      .select("order_status,delivery_fee,item_total,payment_method")
      .limit(0);
    if (probe.error && probe.error.code !== "42703") throw probe.error;
    const legacy = Boolean(probe.error);
    let customerId: string | null = authData.user?.id ?? null;
    if (!legacy && authData.user) {
      const { data: profile, error: profileError } = await service
        .from("users")
        .select("id")
        .eq("auth_id", authData.user.id)
        .maybeSingle();
      if (profile) {
        customerId = profile.id;
      } else if (!profileError) {
        const { data: createdProfile, error: profileCreateError } =
          await service
            .from("users")
            .upsert(
              {
                id: authData.user.id,
                auth_id: authData.user.id,
                name: String(
                  authData.user.user_metadata?.full_name ?? body.customer_name,
                ).slice(0, 80),
                phone,
                role: "customer",
                saved_addresses: [],
              },
              { onConflict: "id" },
            )
            .select("id")
            .single();
        if (profileCreateError) throw profileCreateError;
        customerId = createdProfile.id;
      } else {
        customerId = authData.user.id;
      }
    }

    const { data: savedOrder, error: insertError } = await service
      .from("orders")
      .insert({
        restaurant_id: body.restaurant_id,
        customer_id: customerId,
        customer_name: body.customer_name.trim(),
        customer_phone: phone,
        delivery_address: body.delivery_address.trim(),
        items: legacy
          ? items.map((item, index) => ({
              ...item,
              payment_method: body.payment_method,
              delivery_fee: deliveryFee,
              name: index
                ? item.name
                : item.name +
                  (body.payment_method === "cod"
                    ? " [Cash on delivery]"
                    : " [UPI on delivery]"),
            }))
          : items,
        food_total: foodTotal,
        platform_fee: NETBITE_FLAT_PLATFORM_FEE,
        grand_total: grandTotal,
        status: "new",
        ...(!legacy && {
          item_total: foodTotal,
          gst_amount: 0,
          delivery_fee: deliveryFee,
          order_status: "ORDER_PLACED",
          payment_status: "pending",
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
        }),
      })
      .select(
        "id, restaurant_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, created_at",
      )
      .single();
    if (insertError) throw insertError;

    await setOrderAccessCookie(savedOrder.id);
    return NextResponse.json({ order: savedOrder });
  } catch (error) {
    console.error("[netbite/orders] failed to create order:", error);
    return NextResponse.json(
      { error: "Could not create order" },
      { status: 500 },
    );
  }
}

// Guest history is authorized per order, without exposing guest rows to public clients.
export async function GET(req: NextRequest) {
  const ids = req.nextUrl.searchParams.getAll("id").slice(0, 30)
    .filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) && hasOrderAccess(req, id));
  const headers = { "Cache-Control": "private, no-store" };
  if (!ids.length) return NextResponse.json({ orders: [] }, { headers });
  const { data, error } = await createServiceClient().from("orders")
    .select("id, status, items, food_total, grand_total, payment_method").in("id", ids);
  if (error) return NextResponse.json({ error: "Could not refresh history" }, { status: 503, headers });
  return NextResponse.json({ orders: data }, { headers });
}

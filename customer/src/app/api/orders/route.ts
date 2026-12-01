import { NextRequest, NextResponse } from "next/server";
import { createOrder, getRestaurant, listMenu, listOrders } from "@/lib/db";
import { buildBill } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { setOrderAccessCookie, isRestaurantOwner, isSameOriginMutation } from "@/lib/order-access";
import { normalizeIndianPhone } from "@/lib/phone";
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
    } = body as {
      restaurant_id?: string;
      items?: OrderItem[];
      drop_address?: Address;
      prep_mins?: number;
      customer_name?: string;
      customer_phone?: string;
    };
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

    const restaurant = await getRestaurant(restaurant_id);
    if (!restaurant || !restaurant.is_open) {
      return NextResponse.json({ error: "Restaurant is unavailable" }, { status: 404 });
    }

    const menu = await listMenu(restaurant_id);
    const menuById = new Map(menu.filter((entry) => entry.is_available).map((entry) => [entry.id, entry]));
    const pricedItems: OrderItem[] = [];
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

    const resolvedPrepMins = Math.max(5, Math.min(120, Number(prep_mins) || restaurant.avg_prep_mins || 20));
    const bill = buildBill({
      items: pricedItems,
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      customerLat: drop_address.lat,
      customerLng: drop_address.lng,
      prepMins: resolvedPrepMins,
    });

    const serverSupabase = await createServerSupabase();
    const { data: userData } = serverSupabase
      ? await serverSupabase.auth.getUser()
      : { data: { user: null } };
    let customerId: string | null = null;
    if (userData.user) {
      const service = createServiceClient();
      const { data: profile, error: profileError } = await service
        .from("users")
        .select("id")
        .eq("auth_id", userData.user.id)
        .maybeSingle();
      if (profile) {
        customerId = profile.id;
      } else if (!profileError) {
        const { data: createdProfile, error: profileCreateError } = await service
          .from("users")
          .upsert(
            {
              id: userData.user.id,
              auth_id: userData.user.id,
              name: String(userData.user.user_metadata?.full_name ?? customer_name).slice(0, 80),
              phone: normalizedPhone,
              role: "customer",
              saved_addresses: [],
            },
            { onConflict: "id" }
          )
          .select("id")
          .single();
        if (profileCreateError) throw profileCreateError;
        customerId = createdProfile.id;
      } else {
        customerId = userData.user.id;
      }
    }

    const order = await createOrder({
      customer_id: customerId,
      customer_name: customer_name.trim(),
      customer_phone: normalizedPhone,
      delivery_address: [drop_address.line1, drop_address.area, drop_address.city]
        .filter(Boolean)
        .join(", "),
      restaurant_id,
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
    });

    await setOrderAccessCookie(order.id);
    const { pickup_otp: _pickupOtp, ...customerOrder } = order;
    return NextResponse.json({ order: customerOrder, bill });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}

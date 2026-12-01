/**
 * POST /api/zoho/sync-order
 *
 * Called by the browser (via useCreateNetBiteOrder hook) after insertOrder() succeeds.
 * Runs server-side so Zoho secrets are never exposed to the client.
 */
import { NextRequest, NextResponse } from "next/server";
import { syncOrderToZoho } from "@/lib/zoho-crm";
import { createServiceClient } from "@/lib/supabase/admin";
import { hasOrderAccess } from "@/lib/order-access";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { orderId } = (await req.json()) as { orderId?: string };
    if (!orderId || !hasOrderAccess(req, orderId)) {
      return NextResponse.json({ error: "Order authorization required" }, { status: 403 });
    }

    const service = createServiceClient();
    const { data: order, error: orderError } = await service
      .from("orders")
      .select("id, restaurant_id, customer_name, customer_phone, delivery_address, food_total, platform_fee, grand_total, status")
      .eq("id", orderId)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    const { data: restaurant, error: restaurantError } = await service
      .from("restaurants")
      .select("name, area")
      .eq("id", order.restaurant_id)
      .maybeSingle();
    if (restaurantError) throw restaurantError;
    if (!restaurant) return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });

    syncOrderToZoho({
      orderId: order.id,
      restaurantId: order.restaurant_id,
      restaurantName: restaurant.name,
      restaurantArea: restaurant.area,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      deliveryAddress: order.delivery_address,
      foodTotal: Number(order.food_total),
      platformFee: Number(order.platform_fee),
      grandTotal: Number(order.grand_total),
      status: order.status,
    }).catch((err) => {
      console.error("[api/zoho/sync-order] background sync error:", err);
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/zoho/sync-order] handler error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

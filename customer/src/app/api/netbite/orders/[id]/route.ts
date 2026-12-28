import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { priceExtra } from "@/lib/order-extras";
import { hasOrderAccess, isSameOriginMutation } from "@/lib/order-access";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const receipt = hasOrderAccess(req, id);
    const auth = receipt ? null : await createServerSupabase();
    const userId = (await auth?.auth.getUser())?.data.user?.id;
    if (!receipt && !userId) {
      return NextResponse.json({ error: "Order authorization required" }, { status: 403 });
    }
    let query = createServiceClient().from("orders").select("id, status").eq("id", id);
    if (!receipt) query = query.eq("customer_id", userId!);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    return NextResponse.json({ order: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[netbite/orders] failed to read order status:", error);
    return NextResponse.json({ error: "Could not load order status" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isSameOriginMutation(req) || !hasOrderAccess(req, id)) {
    return NextResponse.json({ error: "Order authorization required" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (typeof body?.item !== "string" || !Number.isFinite(body?.expectedTotal)) {
    return NextResponse.json({ error: "Invalid extra" }, { status: 400 });
  }
  const unavailable = () => NextResponse.json(
    { error: "This order has changed or the kitchen has already accepted it. Check order history." },
    { status: 409 }
  );
  try {
    const db = createServiceClient();
    const { data: order, error } = await db.from("orders")
      .select("restaurant_id, items, food_total, grand_total, status, payment_status, payment_method")
      .eq("id", id).maybeSingle();
    if (error) throw error;
    if (!order || order.status !== "new" || order.payment_status !== "pending" ||
        !["cod", "upi_delivery"].includes(order.payment_method)) return unavailable();
    const extra = priceExtra(order.restaurant_id, order.items, body.item);
    if (!extra || Number(order.grand_total) + extra.price !== body.expectedTotal) return unavailable();
    const food = Number(order.food_total) + extra.price;
    // The predicates are checked again atomically by Postgres, including on concurrent taps.
    const result = await db.from("orders")
      .update({ items: extra.items, food_total: food, item_total: food, grand_total: body.expectedTotal })
      .eq("id", id).eq("status", "new").eq("payment_status", "pending")
      .eq("payment_method", order.payment_method).eq("grand_total", order.grand_total)
      .select("id, items, food_total, grand_total").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return unavailable();
    return NextResponse.json({ order: result.data });
  } catch {
    return NextResponse.json({ error: "Unable to confirm the extra. Check order history before retrying." }, { status: 500 });
  }
}

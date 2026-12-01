import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { hasOrderAccess } from "@/lib/order-access";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!hasOrderAccess(req, id)) {
    return NextResponse.json({ error: "Order authorization required" }, { status: 403 });
  }

  try {
    const { data, error } = await createServiceClient()
      .from("orders")
      .select("id, status, order_status")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    return NextResponse.json({ order: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[netbite/orders] failed to read order status:", error);
    return NextResponse.json({ error: "Could not load order status" }, { status: 500 });
  }
}

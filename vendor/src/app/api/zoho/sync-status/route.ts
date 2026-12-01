/**
 * POST /api/zoho/sync-status
 *
 * Syncs partner kitchen open/closed toggles or order status transitions
 * from the Vendor Dashboard to Zoho CRM server-side (non-blocking).
 */
import { NextRequest, NextResponse } from "next/server";
import {
  syncOrderStatusToZoho,
  syncRestaurantStatusToZoho,
} from "@/lib/zoho-crm";
import { createServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      type?: "order" | "restaurant";
      id?: string;
      status?: string;
    };

    if (!body.id || !body.type) {
      return NextResponse.json(
        { error: "Missing type or id" },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabase();
    if (!supabase) {
      return NextResponse.json({ error: "Authentication is not configured" }, { status: 503 });
    }
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("id")
      .eq("auth_id", userData.user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    const ownerId = profile?.id ?? userData.user.id;

    if (body.type === "order" && body.status) {
      const allowedStatuses = new Set([
        "new",
        "accepted",
        "preparing",
        "ready",
        "picked_up",
        "delivered",
      ]);
      if (!allowedStatuses.has(body.status)) {
        return NextResponse.json({ error: "Invalid order status" }, { status: 400 });
      }
      const { data: order } = await supabase
        .from("orders")
        .select("restaurant_id")
        .eq("id", body.id)
        .maybeSingle();
      if (!order) {
        return NextResponse.json({ error: "Order not found" }, { status: 404 });
      }
      const { data: restaurant } = await supabase
        .from("restaurants")
        .select("id")
        .eq("id", order.restaurant_id)
        .eq("owner_id", ownerId)
        .maybeSingle();
      if (!restaurant) {
        return NextResponse.json({ error: "Restaurant authorization required" }, { status: 403 });
      }
      syncOrderStatusToZoho(body.id, body.status).catch((err) => {
        console.error("[vendor sync-status] order sync error:", err);
      });
    } else if (body.type === "restaurant") {
      const { data: restaurant } = await supabase
        .from("restaurants")
        .select("id, is_open, is_verified")
        .eq("id", body.id)
        .eq("owner_id", ownerId)
        .maybeSingle();
      if (!restaurant) {
        return NextResponse.json({ error: "Restaurant authorization required" }, { status: 403 });
      }
      syncRestaurantStatusToZoho(body.id, {
        is_open: restaurant.is_open,
        is_verified: restaurant.is_verified,
      }).catch((err) => {
        console.error("[vendor sync-status] restaurant sync error:", err);
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[vendor sync-status] handler error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

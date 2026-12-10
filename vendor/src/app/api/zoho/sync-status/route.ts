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
import { getAuthenticatedPartnerContext } from "@/lib/zoho-partner-auth";

export const runtime = "nodejs";

const ALLOWED_ORDER_STATUSES = new Set([
  "new",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
  "delivered",
]);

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

    const auth = await getAuthenticatedPartnerContext();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    if (body.type === "order" && body.status) {
      if (!ALLOWED_ORDER_STATUSES.has(body.status)) {
        return NextResponse.json(
          { error: "Invalid order status" },
          { status: 400 }
        );
      }

      const { data: order } = await auth.supabase
        .from("orders")
        .select("restaurant_id")
        .eq("id", body.id)
        .maybeSingle();

      if (!order) {
        return NextResponse.json({ error: "Order not found" }, { status: 404 });
      }

      const { data: restaurant } = await auth.supabase
        .from("restaurants")
        .select("id")
        .eq("id", order.restaurant_id)
        .in("owner_id", auth.ownerIds)
        .maybeSingle();

      if (!restaurant) {
        return NextResponse.json(
          { error: "Restaurant authorization required" },
          { status: 403 }
        );
      }

      syncOrderStatusToZoho(body.id, body.status).catch((err) => {
        console.error("[vendor sync-status] order sync error:", err);
      });
    } else if (body.type === "restaurant") {
      const { data: restaurant } = await auth.supabase
        .from("restaurants")
        .select("id, is_open, is_verified")
        .eq("id", body.id)
        .in("owner_id", auth.ownerIds)
        .maybeSingle();

      if (!restaurant) {
        return NextResponse.json(
          { error: "Restaurant authorization required" },
          { status: 403 }
        );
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

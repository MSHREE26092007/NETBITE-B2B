import { NextRequest, NextResponse } from "next/server";
import { getAdminAuthStatus } from "@/lib/admin-auth";
import { createAdminSupabaseConnection } from "@/lib/supabase-admin";
import { syncOrderStatusToZoho } from "@/lib/zoho-crm";

const ALLOWED_STATUSES = new Set([
  "new",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
  "delivered",
]);

export async function PATCH(req: NextRequest) {
  const auth = await getAdminAuthStatus();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: "Owner authorization required." },
      { status: auth.configured ? 403 : 401 }
    );
  }

  const conn = createAdminSupabaseConnection();
  if (!conn) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }
  if (conn.mode !== "service_role") {
    return NextResponse.json(
      {
        error:
          "Add SUPABASE_SERVICE_ROLE_KEY to E:\\b2b\\admin\\.env.local to update order statuses from Owner Console.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as { id?: string; status?: string };
    if (!body.id || !body.status || !ALLOWED_STATUSES.has(body.status)) {
      return NextResponse.json({ error: "Valid id and status required." }, { status: 400 });
    }

    const { data, error } = await conn.client
      .from("orders")
      .update({ status: body.status })
      .eq("id", body.id)
      .select("id, status")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    syncOrderStatusToZoho(body.id, body.status).catch((err) => {
      console.error("[admin/orders] Zoho sync error:", err);
    });
    return NextResponse.json({ order: data });
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
}

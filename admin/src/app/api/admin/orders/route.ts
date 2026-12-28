import { NextRequest, NextResponse } from "next/server";
import { getAdminAuthStatus } from "@/lib/admin-auth";
import { createAdminSupabaseConnection } from "@/lib/supabase-admin";
import { syncOrderStatusToZoho } from "@/lib/zoho-crm";

import { previousStatus } from "../../../../../../shared/order-flow";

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
    const previous = previousStatus(body.status ?? "");
    if (!body.id || !body.status || !previous) {
      return NextResponse.json({ error: "Valid id and status required." }, { status: 400 });
    }

    const { data, error } = await conn.client
      .from("orders")
      .update({ status: body.status })
      .eq("id", body.id)
      .eq("status", previous)
      .select("id, status")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (!data) return NextResponse.json({ error: "Order changed. Refresh to see its latest status." }, { status: 409 });
    syncOrderStatusToZoho(body.id, body.status).catch((err) => {
      console.error("[admin/orders] Zoho sync error:", err);
    });
    return NextResponse.json({ order: data });
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getAdminAuthStatus } from "@/lib/admin-auth";
import { createAdminSupabaseConnection } from "@/lib/supabase-admin";
import { syncSupportTicketStatusToZoho } from "@/lib/zoho-crm";

const ALLOWED_TICKET_STATUSES = new Set(["open", "in_progress", "resolved"]);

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
    return NextResponse.json(
      { error: "Supabase not configured." },
      { status: 500 }
    );
  }
  if (conn.mode !== "service_role") {
    return NextResponse.json(
      {
        error:
          "Add SUPABASE_SERVICE_ROLE_KEY to E:\\b2b\\admin\\.env.local to manage support tickets.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      id?: string;
      status?: string;
      adminNotes?: string;
    };
    if (!body.id || !body.status || !ALLOWED_TICKET_STATUSES.has(body.status)) {
      return NextResponse.json(
        { error: "Valid id and status (open | in_progress | resolved) required." },
        { status: 400 }
      );
    }

    const updatePayload: { status: string; admin_notes?: string | null } = {
      status: body.status,
    };
    if (typeof body.adminNotes === "string") {
      updatePayload.admin_notes = body.adminNotes.trim() || null;
    }

    const { data, error } = await conn.client
      .from("support_tickets")
      .update(updatePayload)
      .eq("id", body.id)
      .select("id, ticket_code, status, admin_notes")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    syncSupportTicketStatusToZoho(
      body.id,
      body.status,
      typeof body.adminNotes === "string" ? body.adminNotes : null
    ).catch((err) => {
      console.error("[admin/support-tickets] Zoho sync error:", err);
    });
    return NextResponse.json({ ticket: data });
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}

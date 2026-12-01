import { NextRequest, NextResponse } from "next/server";
import { getAdminAuthStatus } from "@/lib/admin-auth";
import { createAdminSupabaseConnection } from "@/lib/supabase-admin";
import { syncRestaurantStatusToZoho } from "@/lib/zoho-crm";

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
          "Add SUPABASE_SERVICE_ROLE_KEY to E:\\b2b\\admin\\.env.local to verify or pause shops across vendor accounts.",
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      id?: string;
      is_verified?: boolean;
      is_open?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Restaurant id required." }, { status: 400 });
    }

    const updates: Record<string, boolean> = {};
    if (typeof body.is_verified === "boolean") updates.is_verified = body.is_verified;
    if (typeof body.is_open === "boolean") updates.is_open = body.is_open;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No updates specified." }, { status: 400 });
    }

    const { data, error } = await conn.client
      .from("restaurants")
      .update(updates)
      .eq("id", body.id)
      .select("id, is_verified, is_open")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    syncRestaurantStatusToZoho(body.id, updates).catch((err) => {
      console.error("[admin/restaurants] Zoho sync error:", err);
    });
    return NextResponse.json({ restaurant: data });
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
}

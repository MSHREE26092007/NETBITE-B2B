/**
 * POST /api/zoho/sync-restaurant
 *
 * Server-side route in vendor app to sync a newly onboarded restaurant to Zoho CRM.
 * Called by onboarding/page.tsx after createPartnerRestaurantWithMenu() succeeds.
 * Runs server-side so Zoho OAuth secrets are never exposed to the browser.
 */
import { NextRequest, NextResponse } from "next/server";
import { syncRestaurantToZoho } from "@/lib/zoho-crm";
import { createServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { restaurantId?: string };
    if (!body.restaurantId) {
      return NextResponse.json(
        { error: "Missing restaurantId" },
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
    const { data: restaurant, error: restaurantError } = await supabase
      .from("restaurants")
      .select("id, owner_id, name, area, cuisine, phone, fssai_number, upi_id")
      .eq("id", body.restaurantId)
      .eq("owner_id", profile?.id ?? userData.user.id)
      .maybeSingle();
    if (restaurantError || !restaurant) {
      return NextResponse.json({ error: "Restaurant authorization required" }, { status: 403 });
    }

    // Fire-and-forget
    syncRestaurantToZoho({
      restaurantId: restaurant.id,
      name: restaurant.name,
      area: restaurant.area,
      cuisine: restaurant.cuisine,
      phone: restaurant.phone,
      fssai_number: restaurant.fssai_number,
      upi_id: restaurant.upi_id,
    }).catch((err) => {
      console.error("[vendor api/zoho/sync-restaurant] background error:", err);
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[vendor api/zoho/sync-restaurant] handler error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

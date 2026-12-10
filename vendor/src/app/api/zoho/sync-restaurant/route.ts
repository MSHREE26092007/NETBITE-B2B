/**
 * POST /api/zoho/sync-restaurant
 *
 * Server-side route in vendor app to sync a newly onboarded restaurant to Zoho CRM.
 * Called by onboarding/page.tsx after createPartnerRestaurantWithMenu() succeeds.
 * Runs server-side so Zoho OAuth secrets are never exposed to the browser.
 */
import { NextRequest, NextResponse } from "next/server";
import { syncRestaurantToZoho } from "@/lib/zoho-crm";
import { getAuthenticatedPartnerContext } from "@/lib/zoho-partner-auth";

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

    const auth = await getAuthenticatedPartnerContext();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { data: restaurant, error: restaurantError } = await auth.supabase
      .from("restaurants")
      .select("id, owner_id, name, area, cuisine, phone, fssai_number, upi_id")
      .eq("id", body.restaurantId)
      .in("owner_id", auth.ownerIds)
      .maybeSingle();

    if (restaurantError || !restaurant) {
      return NextResponse.json(
        { error: "Restaurant authorization required" },
        { status: 403 }
      );
    }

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

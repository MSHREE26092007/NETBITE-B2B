import { NextRequest, NextResponse } from "next/server";
import {
  createRestaurant,
  listAllRestaurants,
  listRestaurantsNear,
} from "@/lib/db";
import { DEFAULT_LOCATION } from "@/lib/geo";
import { discoverNearbyOsmRestaurants } from "@/lib/osm-discovery";
import { createServerSupabase } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { isDemoMode } from "@/lib/demo/data";
import { isSameOriginMutation } from "@/lib/order-access";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const all = searchParams.get("all") === "1";
    if (all) {
      const restaurants = await listAllRestaurants();
      return NextResponse.json({ restaurants });
    }

    const lat = Number(searchParams.get("lat") ?? DEFAULT_LOCATION.lat);
    const lng = Number(searchParams.get("lng") ?? DEFAULT_LOCATION.lng);
    const radiusKm = Number(searchParams.get("radiusKm") ?? DEFAULT_LOCATION.radiusKm);

    const [partnered, osmNearby] = await Promise.all([
      listRestaurantsNear(lat, lng, radiusKm),
      discoverNearbyOsmRestaurants(lat, lng, radiusKm),
    ]);

    const seenNames = new Set(partnered.map((r) => r.name.toLowerCase()));
    const combined = [
      ...partnered,
      ...osmNearby.filter((r) => !seenNames.has(r.name.toLowerCase())),
    ].sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0));

    return NextResponse.json({ restaurants: combined, lat, lng, radiusKm });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to list restaurants" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }
    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const cuisineTags = Array.isArray(body.cuisine_tags)
      ? body.cuisine_tags.filter((tag: unknown): tag is string => typeof tag === "string").slice(0, 10)
      : [];
    if (
      name.length < 2 ||
      name.length > 120 ||
      address.length < 5 ||
      address.length > 300 ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      return NextResponse.json({ error: "Invalid restaurant details" }, { status: 400 });
    }

    let ownerId: string | null = null;
    if (isDemoMode() && process.env.NODE_ENV !== "production") {
      ownerId = "demo-owner";
    } else {
      const supabase = await createServerSupabase();
      if (!supabase) {
        return NextResponse.json({ error: "Authentication is not configured" }, { status: 503 });
      }
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        return NextResponse.json({ error: "Partner authentication required" }, { status: 401 });
      }
      const service = createServiceClient();
      const { data: profile, error: profileError } = await service
        .from("users")
        .select("id, role")
        .eq("auth_id", userData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile || !["partner", "admin"].includes(profile.role)) {
        return NextResponse.json({ error: "Partner account required" }, { status: 403 });
      }
      ownerId = profile.id;
    }

    const restaurant = await createRestaurant({
      owner_id: ownerId,
      name,
      cuisine_tags: cuisineTags,
      address,
      lat,
      lng,
      is_open: true,
      avg_prep_mins: 20,
      fssai_number: body.fssai_number ?? null,
      commission_rate: 0,
      image_url: body.image_url ?? null,
    });
    return NextResponse.json({ restaurant });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to create restaurant" }, { status: 500 });
  }
}

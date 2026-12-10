import { NextResponse } from "next/server";
import { getDemoStore, isDemoMode } from "@/lib/demo/data";
import { CHENNAI_ZONES, type NetBiteRestaurant } from "@/lib/netbite-data";
import { BONDABITES_KITCHEN } from "@/lib/snack-builder-data";
import { createServerSupabase } from "@/lib/supabase/server";

export async function GET() {
  const restaurants: NetBiteRestaurant[] = [];

  if (isDemoMode()) {
    const store = getDemoStore();
    for (const r of store.restaurants.filter((item) => item.is_open)) {
      const items = store.menuItems.filter(
        (m) => m.restaurant_id === r.id && m.is_available
      );
      if (items.length === 0) continue;
      restaurants.push({
        id: r.id,
        name: r.name,
        category: "Biryani",
        cuisines: r.cuisine_tags ?? ["Chennai Kitchen"],
        zone: r.address ?? "Chennai",
        address: r.address ?? "Chennai",
        lat: r.lat,
        lng: r.lng,
        prep_mins: r.avg_prep_mins ?? 20,
        rating: 4.8,
        verified_menu: true,
        is_veg_only: items.every((it) => it.is_veg),
        cover_image: r.image_url ?? "/images/food/biryani.jpg",
        tagline: "Verified exact counter menu price · 0% commission.",
        commission_rate: 0,
        items: items.map((m) => ({
          id: m.id,
          restaurant_id: r.id,
          name: m.name,
          description: m.description ?? `${m.category} · Exact offline price`,
          offline_price: Number(m.offline_price),
          other_app_price: Math.round(Number(m.offline_price) * 1.32),
          is_veg: Boolean(m.is_veg),
          image_url: m.image_url ?? "/images/food/biryani.jpg",
        })),
      });
    }
  }

  const supabase = await createServerSupabase();
  if (supabase) {
    try {
      const [restRes, menuRes] = await Promise.all([
        supabase.from("restaurants").select("*").eq("is_open", true),
        supabase.from("menu_items").select("*").eq("is_available", true),
      ]);

      const restRows = (restRes.data ?? []) as Array<{
        id: string;
        name: string;
        area: string;
        cuisine: string;
      }>;
      const menuRows = (menuRes.data ?? []) as Array<{
        id: string;
        restaurant_id: string;
        name: string;
        category: string;
        offline_price: number;
        is_veg: boolean;
      }>;

      for (const r of restRows) {
        if (restaurants.some((existing) => existing.id === r.id)) continue;
        const items = menuRows.filter((m) => m.restaurant_id === r.id);
        if (items.length === 0) continue;
        const zoneMatch =
          CHENNAI_ZONES.find(
            (z) => z.label.toLowerCase() === (r.area ?? "").toLowerCase()
          ) ?? CHENNAI_ZONES[2];

        restaurants.push({
          id: r.id,
          name: r.name,
          category: "Biryani",
          cuisines: [r.cuisine, r.area],
          zone: r.area,
          address: `${r.area}, Chennai`,
          lat: zoneMatch.lat,
          lng: zoneMatch.lng,
          prep_mins: 0,
          rating: 4.8,
          verified_menu: true,
          is_veg_only: items.every((m) => Boolean(m.is_veg)),
          cover_image: "/images/food/biryani.jpg",
          tagline: "Verified exact counter menu price · 0% commission.",
          commission_rate: 0,
          items: items.map((m) => ({
            id: m.id,
            restaurant_id: r.id,
            name: m.name,
            description: `${m.category} · Exact offline counter price`,
            offline_price: Number(m.offline_price),
            other_app_price: Math.round(Number(m.offline_price) * 1.32),
            is_veg: Boolean(m.is_veg),
            image_url: "/images/food/biryani.jpg",
          })),
        });
      }
    } catch {
      // Keep fallback empty/partial cleanly
    }
  }

  // Always make NetBite Live Kitchen Instant counter sides & cooling items searchable
  if (
    !restaurants.some(
      (r) =>
        r.id === BONDABITES_KITCHEN.id ||
        r.name.toLowerCase().includes("netbite live kitchen")
    )
  ) {
    restaurants.push(BONDABITES_KITCHEN);
  }

  return NextResponse.json({ restaurants });
}

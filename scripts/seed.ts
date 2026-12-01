/**
 * Seed LocalPlate demo data into Supabase.
 *
 * Usage:
 *   DEMO_MODE=false npx tsx scripts/seed.ts
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { DEMO_MENU, DEMO_RESTAURANTS, DEMO_USERS } from "../src/lib/demo/data";

config({ path: ".env.local" });
config();

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.log("No Supabase credentials — demo mode already ships in-memory seed data.");
    console.log("Restaurants:", DEMO_RESTAURANTS.map((r) => r.name).join(", "));
    console.log("Menu items:", DEMO_MENU.length);
    process.exit(0);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log("Seeding users…");
  const { error: userErr } = await supabase.from("users").upsert(
    DEMO_USERS.map(({ id, name, phone, role, saved_addresses }) => ({
      id,
      name,
      phone,
      role,
      saved_addresses,
    })),
    { onConflict: "id" }
  );
  if (userErr) throw userErr;

  console.log("Seeding restaurants…");
  const { error: restErr } = await supabase.from("restaurants").upsert(
    DEMO_RESTAURANTS.map((r) => ({
      id: r.id,
      owner_id: r.owner_id,
      name: r.name,
      cuisine_tags: r.cuisine_tags,
      address: r.address,
      lat: r.lat,
      lng: r.lng,
      is_open: r.is_open,
      avg_prep_mins: r.avg_prep_mins,
      fssai_number: r.fssai_number,
      commission_rate: 0,
    })),
    { onConflict: "id" }
  );
  if (restErr) throw restErr;

  console.log("Seeding menu items…");
  const { error: menuErr } = await supabase.from("menu_items").upsert(
    DEMO_MENU.map((m) => ({
      id: m.id,
      restaurant_id: m.restaurant_id,
      name: m.name,
      description: m.description,
      category: m.category,
      offline_price: m.offline_price,
      is_veg: m.is_veg,
      is_available: m.is_available,
      prep_mins: m.prep_mins,
    })),
    { onConflict: "id" }
  );
  if (menuErr) throw menuErr;

  console.log("✅ Seed complete:");
  console.log(`  ${DEMO_USERS.length} users`);
  console.log(`  ${DEMO_RESTAURANTS.length} restaurants`);
  console.log(`  ${DEMO_MENU.length} menu items`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

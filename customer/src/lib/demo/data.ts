import type { Delivery, MenuItem, Order, Restaurant, User } from "@/lib/types";

export const DEMO_USERS: User[] = [];
export const DEMO_RESTAURANTS: Restaurant[] = [
  {
    id: "demo-rest-nawabi",
    name: "Nawabi Dum Biryani House",
    cuisine_tags: ["Biryani", "North Indian"],
    address: "OMR, Chennai",
    lat: 12.9369,
    lng: 80.2367,
    is_open: true,
    avg_prep_mins: 25,
    commission_rate: 0,
    source: "partner",
  },
  {
    id: "demo-rest-amma",
    name: "Amma's South Indian Tiffin",
    cuisine_tags: ["South Indian", "Breakfast"],
    address: "Perungudi, Chennai",
    lat: 12.9611,
    lng: 80.2447,
    is_open: true,
    avg_prep_mins: 18,
    commission_rate: 0,
    source: "partner",
  },
  {
    id: "demo-rest-alfaham",
    name: "Al-Faham Shawarma Junction",
    cuisine_tags: ["Shawarma", "Middle Eastern"],
    address: "Thoraipakkam, Chennai",
    lat: 12.9308,
    lng: 80.2332,
    is_open: true,
    avg_prep_mins: 20,
    commission_rate: 0,
    source: "partner",
  },
  {
    id: "demo-rest-crumb",
    name: "Crumb & Crust Bakery",
    cuisine_tags: ["Bakery", "Desserts"],
    address: "Sholinganallur, Chennai",
    lat: 12.901,
    lng: 80.2279,
    is_open: true,
    avg_prep_mins: 15,
    commission_rate: 0,
    source: "partner",
  },
];

export const DEMO_MENU: MenuItem[] = [
  ["demo-rest-nawabi", "Chicken Dum Biryani", 240, false, "Biryani"],
  ["demo-rest-nawabi", "Paneer Biryani", 190, true, "Biryani"],
  ["demo-rest-nawabi", "Chicken 65", 160, false, "Starters"],
  ["demo-rest-nawabi", "Boiled Egg", 40, false, "Sides"],
  ["demo-rest-amma", "Idli (3 pcs)", 60, true, "Tiffin"],
  ["demo-rest-amma", "Masala Dosa", 110, true, "Tiffin"],
  ["demo-rest-amma", "Pongal", 90, true, "Tiffin"],
  ["demo-rest-amma", "Filter Coffee", 45, true, "Drinks"],
  ["demo-rest-alfaham", "Chicken Shawarma Roll", 180, false, "Shawarma"],
  ["demo-rest-alfaham", "Falafel Roll", 140, true, "Shawarma"],
  ["demo-rest-alfaham", "Chicken Al-Faham", 280, false, "Grills"],
  ["demo-rest-alfaham", "Hummus & Pita", 130, true, "Sides"],
  ["demo-rest-crumb", "Veg Puff", 40, true, "Bakery"],
  ["demo-rest-crumb", "Chocolate Brownie", 120, true, "Desserts"],
  ["demo-rest-crumb", "Paneer Sandwich", 150, true, "Snacks"],
  ["demo-rest-crumb", "Butter Croissant", 110, true, "Bakery"],
].map(([restaurant_id, name, offline_price, is_veg, category], index) => ({
  id: `demo-menu-${index + 1}`,
  restaurant_id: restaurant_id as string,
  name: name as string,
  description: "Demo menu item",
  category: category as string,
  offline_price: offline_price as number,
  is_veg: is_veg as boolean,
  is_available: true,
  prep_mins: 15,
}));

/** In-memory runtime store used when Supabase service-role credentials are not configured */
class DemoStore {
  users: User[] = DEMO_USERS.map((user) => ({ ...user }));
  restaurants: Restaurant[] = DEMO_RESTAURANTS.map((restaurant) => ({
    ...restaurant,
    cuisine_tags: [...restaurant.cuisine_tags],
  }));
  menuItems: MenuItem[] = DEMO_MENU.map((item) => ({ ...item }));
  osmRestaurants: Record<string, Restaurant> = {};
  osmMenus: Record<string, MenuItem[]> = {};
  orders: Order[] = [];
  deliveries: Delivery[] = [];

  reset() {
    this.users = DEMO_USERS.map((user) => ({ ...user }));
    this.restaurants = DEMO_RESTAURANTS.map((restaurant) => ({
      ...restaurant,
      cuisine_tags: [...restaurant.cuisine_tags],
    }));
    this.menuItems = DEMO_MENU.map((item) => ({ ...item }));
    this.osmRestaurants = {};
    this.osmMenus = {};
    this.orders = [];
    this.deliveries = [];
  }
}

const globalKey = "__localplate_demo_store__";

export function getDemoStore(): DemoStore {
  const g = globalThis as unknown as Record<string, DemoStore | undefined>;
  if (!g[globalKey]) {
    g[globalKey] = new DemoStore();
  }
  return g[globalKey]!;
}

export function isDemoMode(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.DEMO_MODE === "true") return true;
  if (process.env.DEMO_MODE === "false") return false;
  return !(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

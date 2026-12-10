export type ChennaiZoneId =
  | "vandalur"
  | "kelambakkam"
  | "omr"
  | "velachery"
  | "current"
  | "custom";

export interface ChennaiZone {
  id: ChennaiZoneId;
  label: string;
  landmark: string;
  lat: number;
  lng: number;
  isDetected?: boolean;
  detectionMethod?: "gps" | "ip" | "search";
  accuracyMeters?: number;
  nearestCorridor?: string;
  nearestDistKm?: number;
}

export const CHENNAI_ZONES: ChennaiZone[] = [
  {
    id: "vandalur",
    label: "Vandalur",
    landmark: "GST Road · Zoo Junction",
    lat: 12.8926,
    lng: 80.0815,
  },
  {
    id: "kelambakkam",
    label: "Kelambakkam",
    landmark: "OMR IT Corridor · Pudupakkam",
    lat: 12.7897,
    lng: 80.2206,
  },
  {
    id: "omr",
    label: "OMR",
    landmark: "Thoraipakkam · Perungudi",
    lat: 12.9369,
    lng: 80.2367,
  },
  {
    id: "velachery",
    label: "Velachery",
    landmark: "100 Ft Bypass · Vijayanagar",
    lat: 12.9815,
    lng: 80.218,
  },
];

export type NetBiteCategory =
  | "All"
  | "Biryani"
  | "Shawarma"
  | "South Indian Tiffin"
  | "Burgers"
  | "Momos"
  | "Cold Coffee";

export const NETBITE_CATEGORIES: NetBiteCategory[] = [
  "All",
  "Biryani",
  "Shawarma",
  "South Indian Tiffin",
  "Burgers",
  "Momos",
  "Cold Coffee",
];

/** PostgreSQL table: `restaurants` */
export interface NetBiteRestaurant {
  id: string;
  name: string;
  category: Exclude<NetBiteCategory, "All">;
  cuisines: string[];
  zone: string;
  address: string;
  lat: number;
  lng: number;
  prep_mins: number;
  rating: number;
  verified_menu: boolean;
  is_veg_only: boolean;
  cover_image: string;
  tagline: string;
  commission_rate: 0;
  items: NetBiteMenuItem[];
}

/** PostgreSQL table: `menu_items` */
export interface NetBiteMenuItem {
  id: string;
  restaurant_id: string;
  name: string;
  description: string;
  offline_price: number;
  other_app_price: number;
  is_veg: boolean;
  is_bestseller?: boolean;
  image_url: string;
}

/** PostgreSQL table: `orders` */
export interface NetBiteOrder {
  id: string;
  user_id: string | null;
  restaurant_id: string;
  restaurant_name: string;
  zone_label: string;
  customer_name?: string;
  customer_phone?: string;
  delivery_address?: string;
  items: Array<{
    menu_item_id: string;
    name: string;
    offline_price: number;
    other_app_price: number;
    quantity: number;
    is_veg: boolean;
  }>;
  item_total: number;
  platform_fee: 15;
  markup_fee: 0;
  tip_fee: 0;
  delivery_fee: number;
  grand_total: number;
  other_apps_total: number;
  savings: number;
  status:
    | "ORDER_CONFIRMED"
    | "KITCHEN_PREPARING"
    | "COURIER_EN_ROUTE"
    | "DELIVERED"
    | "CANCELLED";
  live_status?:
    | "new"
    | "accepted"
    | "preparing"
    | "ready"
    | "picked_up"
    | "delivered"
    | "cancelled";
  payment_method?: "upi_delivery" | "cod" | "razorpay";
  payment_status?: "pending" | "paid" | "failed" | "refunded";
  prep_mode?: "instant" | "standard";
  prep_mins?: number;
  accepted_at?: string;
  cancelled_at?: string;
  cancel_reason?: string;
  created_at: string;
}

export const NETBITE_FLAT_PLATFORM_FEE = 15;
export const NETBITE_COOLING_WINDOW_SECS = 120;

export function getCoolingWindowRemainingSecs(
  createdAtIso: string | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!createdAtIso) return 0;
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return 0;
  const elapsedSecs = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  return Math.max(0, NETBITE_COOLING_WINDOW_SECS - elapsedSecs);
}

/** Computes transparent at-cost direct bike courier fare from road-adjusted distance. */
export function calcCourierFee(distKm: number): number {
  return distKm <= 2 ? 25 : Math.round(25 + (distKm - 2) * 7);
}

/** Demo eateries removed — shops appear dynamically once added by partners. */
export const CHENNAI_EATERIES: NetBiteRestaurant[] = [];

export function calcZoneDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const straight = 2 * R * Math.asin(Math.sqrt(a));
  return Math.max(0.8, Math.round(straight * 1.25 * 10) / 10);
}

/** Find the closest preset Chennai corridor using Haversine road-adjusted distance. */
export function findNearestChennaiZone(
  lat: number,
  lng: number
): { zone: ChennaiZone; distKm: number } {
  let closest = CHENNAI_ZONES[0];
  let bestDist = Infinity;
  for (const z of CHENNAI_ZONES) {
    const d = calcZoneDistanceKm(lat, lng, z.lat, z.lng);
    if (d < bestDist) {
      bestDist = d;
      closest = z;
    }
  }
  return { zone: closest, distKm: bestDist };
}

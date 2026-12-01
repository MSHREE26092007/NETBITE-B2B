import { distanceKm } from "@/lib/geo";
import { getDemoStore } from "@/lib/demo/data";
import type { MenuItem, Restaurant } from "@/lib/types";

const USER_AGENT = "LocalPlateApp/1.0 (https://github.com/localplate)";

interface NominatimPlace {
  osm_type: "node" | "way" | "relation";
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  type?: string;
  address?: {
    road?: string;
    neighbourhood?: string;
    quarter?: string;
    suburb?: string;
    city?: string;
    town?: string;
    state_district?: string;
    state?: string;
  };
  extratags?: {
    cuisine?: string;
  } | null;
}

interface CoverVisual {
  tags: string[];
  image: string;
  prepMins: number;
}

const VISUAL_RULES: Array<{ keywords: string[]; visual: CoverVisual }> = [
  {
    keywords: ["pizza", "italian"],
    visual: { tags: ["Pizza", "Italian"], image: "/images/food/pizza.jpg", prepMins: 20 },
  },
  {
    keywords: [
      "dosa",
      "tiffin",
      "idli",
      "south_indian",
      "south indian",
      "udupi",
      "darshini",
      "bhavan",
      "srinivasa",
      "kaapi",
    ],
    visual: { tags: ["South Indian", "Tiffin"], image: "/images/food/dosa.jpg", prepMins: 15 },
  },
  {
    keywords: ["biryani", "shawarma", "kebab"],
    visual: { tags: ["Biryani", "Mughlai"], image: "/images/food/biryani.jpg", prepMins: 22 },
  },
  {
    keywords: ["bakery", "cafe", "coffee", "chai", "tea", "juice"],
    visual: { tags: ["Cafe", "Bakery"], image: "/images/food/coffee.jpg", prepMins: 12 },
  },
  {
    keywords: ["chaat", "sweets", "mithai", "samosa", "sweet", "snacks"],
    visual: { tags: ["Chaat", "Snacks"], image: "/images/food/samosa.jpg", prepMins: 12 },
  },
  {
    keywords: ["chinese", "noodle", "asian", "momos"],
    visual: { tags: ["Chinese", "Asian"], image: "/images/food/noodles.jpg", prepMins: 18 },
  },
  {
    keywords: ["burger", "sandwich", "fast_food"],
    visual: { tags: ["Burgers", "Fast Food"], image: "/images/food/burger.jpg", prepMins: 15 },
  },
];

const DEFAULT_VISUAL: CoverVisual = {
  tags: ["Restaurant"],
  image: "/images/food/butter-chicken.jpg",
  prepMins: 20,
};

function pickVisual(name: string, cuisineRaw?: string, type?: string): CoverVisual {
  const haystack = `${name} ${cuisineRaw ?? ""} ${type ?? ""}`.toLowerCase();
  const matched = VISUAL_RULES.find((rule) =>
    rule.keywords.some((kw) => haystack.includes(kw))
  );
  return matched ? matched.visual : DEFAULT_VISUAL;
}

function formatOsmAddress(place: NominatimPlace): string {
  const a = place.address;
  if (!a) return place.display_name ?? "Nearby location";
  const parts = [
    a.road,
    a.neighbourhood ?? a.quarter ?? a.suburb,
    a.city ?? a.town ?? a.state_district,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : place.display_name ?? "Nearby location";
}

function withUploadedMenu(restaurant: Restaurant, menu: MenuItem[]): Restaurant {
  if (menu.length === 0) return restaurant;
  const available = menu.filter((m) => m.is_available);
  const prices = available.map((m) => Number(m.offline_price));
  return {
    ...restaurant,
    min_price: prices.length > 0 ? Math.min(...prices) : undefined,
    is_pure_veg: available.length > 0 && available.every((m) => m.is_veg),
    popular_dishes: available.slice(0, 6).map((m) => m.name),
    pocket_deals: available
      .filter((m) => Number(m.offline_price) <= 149)
      .slice(0, 3)
      .map((m) => ({
        id: m.id,
        name: m.name,
        price: Number(m.offline_price),
        image_url: m.image_url,
        is_veg: m.is_veg,
      })),
  };
}

function osmPlaceToRestaurant(
  place: NominatimPlace,
  refLat?: number,
  refLng?: number
): { restaurant: Restaurant; menu: MenuItem[] } {
  const id = `osm-${place.osm_type}-${place.osm_id}`;
  const name = place.name || place.display_name?.split(",")[0] || "Local Eatery";
  const vis = pickVisual(name, place.extratags?.cuisine, place.type);

  const rawCuisines = (place.extratags?.cuisine ?? "")
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) =>
      s
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
    );

  const cuisineTags = rawCuisines.length > 0 ? rawCuisines.slice(0, 3) : vis.tags;
  const lat = Number(place.lat);
  const lng = Number(place.lon);
  const dist =
    refLat != null && refLng != null
      ? Math.round(distanceKm(refLat, refLng, lat, lng) * 100) / 100
      : undefined;

  const store = getDemoStore();
  const realMenu = store.menuItems.filter((m) => m.restaurant_id === id);

  const base: Restaurant = {
    id,
    name,
    cuisine_tags: cuisineTags,
    address: formatOsmAddress(place),
    lat,
    lng,
    is_open: true,
    avg_prep_mins: vis.prepMins,
    fssai_number: null,
    commission_rate: 0,
    image_url: vis.image,
    distance_km: dist,
    source: "osm_nearby",
  };

  return {
    restaurant: withUploadedMenu(base, realMenu),
    menu: realMenu,
  };
}

async function queryNominatimRestaurants(
  lat: number,
  lng: number,
  deltaDeg: number,
  query: string
): Promise<NominatimPlace[]> {
  const left = lng - deltaDeg;
  const right = lng + deltaDeg;
  const top = lat + deltaDeg;
  const bottom = lat - deltaDeg;
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    query
  )}&format=json&limit=20&addressdetails=1&extratags=1&viewbox=${left},${top},${right},${bottom}&bounded=1`;

  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  return (await res.json()) as NominatimPlace[];
}

const osmCache = new Map<string, { ts: number; restaurants: Restaurant[] }>();
const OSM_CACHE_TTL_MS = 10 * 60 * 1000;

export async function discoverNearbyOsmRestaurants(
  lat: number,
  lng: number,
  radiusKm = 5
): Promise<Restaurant[]> {
  const store = getDemoStore();
  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)},${radiusKm}`;
  const cached = osmCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < OSM_CACHE_TTL_MS) {
    return cached.restaurants.map((r) => {
      const realMenu = store.menuItems.filter((m) => m.restaurant_id === r.id);
      return withUploadedMenu(
        {
          ...r,
          distance_km:
            Math.round(distanceKm(lat, lng, r.lat, r.lng) * 100) / 100,
        },
        realMenu
      );
    });
  }

  try {
    const delta = Math.max(0.035, radiusKm / 111);
    const restaurants = await queryNominatimRestaurants(lat, lng, delta, "restaurant");
    let cafes: NominatimPlace[] = [];
    if (restaurants.length < 6) {
      cafes = await queryNominatimRestaurants(lat, lng, delta, "cafe");
    }

    const combined = [...restaurants, ...cafes];
    const seen = new Set<string>();
    const results: Restaurant[] = [];

    for (const place of combined) {
      if (!place.name || !place.lat || !place.lon) continue;
      const key = `${place.osm_type}-${place.osm_id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const { restaurant } = osmPlaceToRestaurant(place, lat, lng);
      if ((restaurant.distance_km ?? 99) > radiusKm + 2) continue;

      store.osmRestaurants[restaurant.id] = restaurant;
      results.push(restaurant);
    }

    const sorted = results.sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0));
    if (sorted.length > 0) {
      osmCache.set(cacheKey, { ts: Date.now(), restaurants: sorted });
    }
    return sorted;
  } catch (e) {
    console.warn("[osm-discovery] skipped:", e);
    return [];
  }
}

export async function lookupOsmRestaurantById(
  id: string
): Promise<{ restaurant: Restaurant; menu: MenuItem[] } | null> {
  const store = getDemoStore();
  const realMenu = store.menuItems.filter((m) => m.restaurant_id === id);
  if (store.osmRestaurants[id]) {
    return {
      restaurant: withUploadedMenu(store.osmRestaurants[id], realMenu),
      menu: realMenu,
    };
  }

  const m = id.match(/^osm-(node|way|relation)-(\d+)$/);
  if (!m) return null;
  const prefix = m[1][0].toUpperCase();
  const osmId = `${prefix}${m[2]}`;

  try {
    const url = `https://nominatim.openstreetmap.org/lookup?osm_ids=${osmId}&format=json&addressdetails=1&extratags=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as NominatimPlace[];
    if (!rows[0]) return null;

    const mapped = osmPlaceToRestaurant(rows[0]);
    store.osmRestaurants[mapped.restaurant.id] = mapped.restaurant;
    return mapped;
  } catch {
    return null;
  }
}

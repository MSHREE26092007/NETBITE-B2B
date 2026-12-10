import { distanceKm } from "@/lib/geo";

export interface RoadRoute {
  distanceKm: number;
  rideMins: number;
  pickupStreet?: string;
  dropStreet?: string;
  source: "osrm" | "estimated";
}

interface OsrmResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
  }>;
  waypoints?: Array<{
    name?: string;
  }>;
}

const routeCache = new Map<string, { ts: number; ttlMs: number; route: RoadRoute }>();
const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const FALLBACK_CACHE_TTL_MS = 60 * 1000;

/**
 * Fetches actual OpenStreetMap road distance and travel duration via the keyless OSRM API.
 * Falls back cleanly to a 1.35x urban road winding multiplier on straight-line Haversine distance.
 */
export async function getRoadRoute(
  pickupLat: number,
  pickupLng: number,
  dropLat: number,
  dropLng: number
): Promise<RoadRoute> {
  const key = `${pickupLat.toFixed(4)},${pickupLng.toFixed(4)}->${dropLat.toFixed(4)},${dropLng.toFixed(4)}`;
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.ts < cached.ttlMs) {
    return cached.route;
  }

  const straightKm = distanceKm(pickupLat, pickupLng, dropLat, dropLng);

  if (straightKm < 0.05) {
    return {
      distanceKm: Math.round(straightKm * 100) / 100,
      rideMins: 8,
      source: "estimated",
    };
  }

  try {
    const coords = `${pickupLng},${pickupLat};${dropLng},${dropLat}`;
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`;
    const res = await fetch(url, {
      headers: { "User-Agent": "LocalPlateApp/1.0" },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const data = (await res.json()) as OsrmResponse;
      const top = data.routes?.[0];
      if (data.code === "Ok" && typeof top?.distance === "number") {
        const roadKm = Math.round((top.distance / 1000) * 100) / 100;
        const baseMins =
          typeof top.duration === "number"
            ? Math.round((top.duration / 60) * 1.15)
            : Math.round(roadKm * 3.5);

        const route: RoadRoute = {
          distanceKm: Math.max(0.1, roadKm),
          rideMins: Math.max(8, baseMins),
          pickupStreet: data.waypoints?.[0]?.name || undefined,
          dropStreet: data.waypoints?.[1]?.name || undefined,
          source: "osrm",
        };
        routeCache.set(key, { ts: Date.now(), ttlMs: ROUTE_CACHE_TTL_MS, route });
        return route;
      }
    }
  } catch {
    // Fall back to estimated road multiplier below
  }

  const fallbackKm = Math.round(straightKm * 1.35 * 100) / 100;
  const fallbackRoute: RoadRoute = {
    distanceKm: fallbackKm,
    rideMins: Math.max(8, Math.round(fallbackKm * 3.5)),
    source: "estimated",
  };
  routeCache.set(key, { ts: Date.now(), ttlMs: FALLBACK_CACHE_TTL_MS, route: fallbackRoute });
  return fallbackRoute;
}

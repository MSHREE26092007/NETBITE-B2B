import { NextRequest, NextResponse } from "next/server";

const USER_AGENT = "LocalPlateApp/1.0 (https://github.com/localplate)";

interface NominatimAddress {
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  road?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  state_district?: string;
  state?: string;
}

interface GeoResult {
  label: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
  displayName?: string;
  source?: "ip" | "fallback";
}

const FALLBACK_PLACES: GeoResult[] = [
  { label: "Indiranagar, Bengaluru", area: "Indiranagar", city: "Bengaluru", lat: 12.9784, lng: 77.6408 },
  { label: "Koramangala, Bengaluru", area: "Koramangala", city: "Bengaluru", lat: 12.9352, lng: 77.6245 },
  { label: "HSR Layout, Bengaluru", area: "HSR Layout", city: "Bengaluru", lat: 12.9116, lng: 77.6473 },
  { label: "Whitefield, Bengaluru", area: "Whitefield", city: "Bengaluru", lat: 12.9698, lng: 77.75 },
  { label: "Bandra, Mumbai", area: "Bandra", city: "Mumbai", lat: 19.0596, lng: 72.8295 },
  { label: "Andheri West, Mumbai", area: "Andheri West", city: "Mumbai", lat: 19.1364, lng: 72.8296 },
  { label: "T Nagar, Chennai", area: "T Nagar", city: "Chennai", lat: 13.0418, lng: 80.2341 },
  { label: "Anna Nagar, Chennai", area: "Anna Nagar", city: "Chennai", lat: 13.085, lng: 80.2101 },
  { label: "Ambattur, Chennai", area: "Ambattur", city: "Chennai", lat: 13.0982, lng: 80.1615 },
  { label: "Connaught Place, New Delhi", area: "Connaught Place", city: "New Delhi", lat: 28.6315, lng: 77.2167 },
  { label: "Madhapur, Hyderabad", area: "Madhapur", city: "Hyderabad", lat: 17.4483, lng: 78.3915 },
  { label: "Koregaon Park, Pune", area: "Koregaon Park", city: "Pune", lat: 18.5362, lng: 73.894 },
];

const cache = new Map<string, { ts: number; data: unknown }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(key: string, data: unknown) {
  cache.set(key, { ts: Date.now(), data });
}

function formatLocationLabel(
  addr: NominatimAddress | undefined,
  fallbackLat: number,
  fallbackLng: number
) {
  const area =
    addr?.suburb ||
    addr?.neighbourhood ||
    addr?.quarter ||
    addr?.road ||
    addr?.village ||
    addr?.town ||
    addr?.city_district ||
    "Current area";
  const city =
    addr?.city ||
    addr?.town ||
    addr?.state_district ||
    addr?.state ||
    `${fallbackLat.toFixed(3)}, ${fallbackLng.toFixed(3)}`;
  const label = area === city ? area : `${area}, ${city}`;
  return { area, city, label };
}

async function detectIpLocation(): Promise<GeoResult> {
  const cached = getCached<GeoResult>("ip-loc");
  if (cached) return cached;

  try {
    const res = await fetch("https://ipwho.is/", {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const d = (await res.json()) as {
        success?: boolean;
        city?: string;
        region?: string;
        latitude?: number;
        longitude?: number;
      };
      if (d.success !== false && typeof d.latitude === "number" && typeof d.longitude === "number") {
        const area = d.city || d.region || "Current area";
        const city = d.region || d.city || "India";
        const result: GeoResult = {
          label: area === city ? area : `${area}, ${city}`,
          area,
          city,
          lat: d.latitude,
          lng: d.longitude,
          source: "ip",
        };
        setCached("ip-loc", result);
        return result;
      }
    }
  } catch {
    // Try secondary IP geolocation provider
  }

  try {
    const res = await fetch("https://ipapi.co/json/", {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const d = (await res.json()) as {
        city?: string;
        region?: string;
        latitude?: number;
        longitude?: number;
      };
      if (typeof d.latitude === "number" && typeof d.longitude === "number") {
        const area = d.city || d.region || "Current area";
        const city = d.region || d.city || "India";
        const result: GeoResult = {
          label: area === city ? area : `${area}, ${city}`,
          area,
          city,
          lat: d.latitude,
          lng: d.longitude,
          source: "ip",
        };
        setCached("ip-loc", result);
        return result;
      }
    }
  } catch {
    // Fallback below
  }

  return { ...FALLBACK_PLACES[0], source: "fallback" };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ipMode = searchParams.get("ip") === "1";
  const q = searchParams.get("q")?.trim();
  const latStr = searchParams.get("lat");
  const lngStr = searchParams.get("lng");

  try {
    if (ipMode) {
      const result = await detectIpLocation();
      return NextResponse.json({ ...result, source: result.source ?? "ip" });
    }

    if (q) {
      const cacheKey = `q:${q.toLowerCase()}`;
      const cached = getCached<GeoResult[]>(cacheKey);
      if (cached) {
        return NextResponse.json({ results: cached });
      }

      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
          q
        )}&format=json&addressdetails=1&limit=5&countrycodes=in`;
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(7000),
        });
        if (res.ok) {
          const items = (await res.json()) as Array<{
            lat: string;
            lon: string;
            display_name: string;
            name?: string;
            address?: NominatimAddress;
          }>;
          const results: GeoResult[] = items.map((it) => {
            const lat = Number(it.lat);
            const lng = Number(it.lon);
            const fmt = formatLocationLabel(it.address, lat, lng);
            const label =
              it.name && !fmt.label.startsWith(it.name)
                ? `${it.name}, ${fmt.city}`
                : fmt.label;
            return {
              label,
              area: it.name || fmt.area,
              city: fmt.city,
              lat,
              lng,
              displayName: it.display_name,
            };
          });
          if (results.length > 0) {
            setCached(cacheKey, results);
            return NextResponse.json({ results });
          }
        }
      } catch {
        // Fallback to built-in Indian cities list below
      }

      const ql = q.toLowerCase();
      const matched = FALLBACK_PLACES.filter(
        (p) =>
          p.label.toLowerCase().includes(ql) ||
          p.area.toLowerCase().includes(ql) ||
          p.city.toLowerCase().includes(ql)
      );
      return NextResponse.json({ results: matched });
    }

    if (latStr && lngStr) {
      const lat = Number(latStr);
      const lng = Number(lngStr);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
      }
      const cacheKey = `rev:${lat.toFixed(3)},${lng.toFixed(3)}`;
      const cached = getCached<GeoResult>(cacheKey);
      if (cached) {
        return NextResponse.json({ ...cached, lat, lng });
      }

      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`;
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            display_name?: string;
            address?: NominatimAddress;
          };
          const fmt = formatLocationLabel(data.address, lat, lng);
          const result: GeoResult = {
            ...fmt,
            lat,
            lng,
            displayName: data.display_name ?? fmt.label,
          };
          setCached(cacheKey, result);
          return NextResponse.json(result);
        }
      } catch {
        // Fallback when Nominatim reverse lookup fails/times out
      }
      return NextResponse.json({
        label: `Current location (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        area: "Current location",
        city: `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
        lat,
        lng,
      });
    }

    return NextResponse.json({ error: "Provide ip=1, q, or lat/lng" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Geocoding failed" }, { status: 500 });
  }
}

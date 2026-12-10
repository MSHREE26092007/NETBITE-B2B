import { NextRequest, NextResponse } from "next/server";
import { findNearestChennaiZone } from "@/lib/netbite-data";

const USER_AGENT = "NetBiteChennai/1.0 (https://netbite-customer.vercel.app)";

interface NominatimAddress {
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  residential?: string;
  locality?: string;
  hamlet?: string;
  road?: string;
  city_district?: string;
  county?: string;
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
  { label: "VIT Chennai, Chennai", area: "VIT Chennai", city: "Chennai", lat: 12.8422, lng: 80.154 },
  { label: "Ponmar, Chennai", area: "Ponmar", city: "Chennai", lat: 12.8488, lng: 80.168 },
  { label: "Kandigai, Chennai", area: "Kandigai", city: "Chennai", lat: 12.8395, lng: 80.1375 },
  { label: "Mambakkam, Chennai", area: "Mambakkam", city: "Chennai", lat: 12.8315, lng: 80.1695 },
  { label: "SRM Kattankulathur, Chennai", area: "SRM Kattankulathur", city: "Chennai", lat: 12.823, lng: 80.0444 },
  { label: "Siruseri SIPCOT, Chennai", area: "Siruseri SIPCOT", city: "Chennai", lat: 12.8267, lng: 80.2215 },
  { label: "OMR (Thoraipakkam), Chennai", area: "OMR Thoraipakkam", city: "Chennai", lat: 12.9369, lng: 80.2367 },
  { label: "Sholinganallur, Chennai", area: "Sholinganallur", city: "Chennai", lat: 12.901, lng: 80.2279 },
  { label: "Perungudi, Chennai", area: "Perungudi", city: "Chennai", lat: 12.9654, lng: 80.2461 },
  { label: "Velachery, Chennai", area: "Velachery", city: "Chennai", lat: 12.9791, lng: 80.2212 },
  { label: "Kelambakkam, Chennai", area: "Kelambakkam", city: "Chennai", lat: 12.7897, lng: 80.2214 },
  { label: "Vandalur, Chennai", area: "Vandalur", city: "Chennai", lat: 12.8913, lng: 80.081 },
  { label: "Adyar, Chennai", area: "Adyar", city: "Chennai", lat: 13.0012, lng: 80.2565 },
  { label: "Guindy, Chennai", area: "Guindy", city: "Chennai", lat: 13.0067, lng: 80.2206 },
  { label: "T Nagar, Chennai", area: "T Nagar", city: "Chennai", lat: 13.0418, lng: 80.2341 },
  { label: "Anna Nagar, Chennai", area: "Anna Nagar", city: "Chennai", lat: 13.085, lng: 80.2101 },
  { label: "Tambaram, Chennai", area: "Tambaram", city: "Chennai", lat: 12.9249, lng: 80.1 },
  { label: "Porur, Chennai", area: "Porur", city: "Chennai", lat: 13.0382, lng: 80.1565 },
  { label: "Mylapore, Chennai", area: "Mylapore", city: "Chennai", lat: 13.0368, lng: 80.2676 },
  { label: "Ambattur, Chennai", area: "Ambattur", city: "Chennai", lat: 13.0982, lng: 80.1615 },
  { label: "Indiranagar, Bengaluru", area: "Indiranagar", city: "Bengaluru", lat: 12.9784, lng: 77.6408 },
  { label: "Koramangala, Bengaluru", area: "Koramangala", city: "Bengaluru", lat: 12.9352, lng: 77.6245 },
  { label: "Bandra, Mumbai", area: "Bandra", city: "Mumbai", lat: 19.0596, lng: 72.8295 },
  { label: "Connaught Place, New Delhi", area: "Connaught Place", city: "New Delhi", lat: 28.6315, lng: 77.2167 },
  { label: "Madhapur, Hyderabad", area: "Madhapur", city: "Hyderabad", lat: 17.4483, lng: 78.3915 },
];

interface CampusFence {
  area: string;
  city: string;
  lat: number;
  lng: number;
  radiusKm: number;
}

const CHENNAI_LANDMARK_FENCES: CampusFence[] = [
  { area: "VIT Chennai", city: "Chennai", lat: 12.8422, lng: 80.154, radiusKm: 1.45 },
  { area: "IIITDM · Kandigai", city: "Chennai", lat: 12.8394, lng: 80.1375, radiusKm: 1.1 },
  { area: "SRM Kattankulathur", city: "Chennai", lat: 12.823, lng: 80.0444, radiusKm: 1.6 },
  { area: "SSN Kalavakkam", city: "Chennai", lat: 12.7525, lng: 80.1972, radiusKm: 1.3 },
  { area: "Sathyabama · OMR", city: "Chennai", lat: 12.8729, lng: 80.2261, radiusKm: 1.15 },
  { area: "Siruseri SIPCOT", city: "Chennai", lat: 12.8267, lng: 80.2215, radiusKm: 1.4 },
];

function straightKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function resolveChennaiLandmark(lat: number, lng: number): GeoResult | null {
  let best: CampusFence | null = null;
  let bestDist = Infinity;
  for (const fence of CHENNAI_LANDMARK_FENCES) {
    const d = straightKm(lat, lng, fence.lat, fence.lng);
    if (d <= fence.radiusKm && d < bestDist) {
      bestDist = d;
      best = fence;
    }
  }
  if (!best) return null;
  return {
    area: best.area,
    city: best.city,
    label: `${best.area}, ${best.city}`,
    lat,
    lng,
    displayName: `${best.area}, Vandalur–Kelambakkam Corridor, ${best.city}`,
  };
}

function normalizeCityName(val?: string): string {
  const stripped = stripMunicipalPrefix(val);
  if (!stripped) return "";
  if (/^chennai metropolitan area$/i.test(stripped)) return "Chennai";
  return stripped;
}

/** Avoids confusing South Chennai's Chengalpattu revenue village "Kolathur" (600127) with North Chennai Kolathur (40km away). */
function isMisleadingSouthKolathur(
  candidate: string | undefined,
  lat: number,
  addr?: NominatimAddress
): boolean {
  if (!candidate) return false;
  if (!/^kolathur$/i.test(candidate.trim())) return false;
  return (
    lat < 12.98 ||
    /chengalpattu|vandalur/i.test(`${addr?.state_district ?? ""} ${addr?.county ?? ""}`)
  );
}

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

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, "").trim();
  if (!clean) return true;
  if (clean === "::1" || clean === "localhost") return true;
  if (/^(127\.|10\.|192\.168\.|0\.)/.test(clean)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(clean)) return true;
  if (/^(fc|fd|fe80):/i.test(clean)) return true;
  return false;
}

function extractClientIp(req: NextRequest): string | null {
  const candidates = [
    req.headers.get("x-vercel-forwarded-for"),
    req.headers.get("x-forwarded-for"),
    req.headers.get("x-real-ip"),
    req.headers.get("cf-connecting-ip"),
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw.split(",")[0]?.trim();
    if (first && !isPrivateOrLoopbackIp(first)) {
      return first;
    }
  }
  return null;
}

function decodeHeaderText(val: string | null): string {
  if (!val) return "";
  try {
    return decodeURIComponent(val).trim();
  } catch {
    return val.trim();
  }
}

function stripMunicipalPrefix(val?: string): string {
  const raw = (val ?? "").trim();
  if (!raw) return "";
  if (/^ward\s*\d+$/i.test(raw)) return "";
  const cleaned = raw.replace(/^(zone|ward)\s*\d+\s*[-,:]*\s*/i, "").trim();
  return cleaned;
}

function pickCleanLocality(candidates: Array<string | undefined>): string {
  // Prefer authentic neighbourhood/locality names before municipal Zone/Ward entries
  for (const raw of candidates) {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) continue;
    if (/^(zone|ward)\s*\d+/i.test(trimmed)) continue;
    return trimmed;
  }
  for (const raw of candidates) {
    const stripped = stripMunicipalPrefix(raw);
    if (stripped) return stripped;
  }
  return "";
}

function formatLocationLabel(
  addr: NominatimAddress | undefined,
  fallbackLat: number,
  fallbackLng: number
) {
  const landmark = resolveChennaiLandmark(fallbackLat, fallbackLng);
  if (landmark) {
    return { area: landmark.area, city: landmark.city, label: landmark.label };
  }

  const filterMisleading = (v?: string) =>
    isMisleadingSouthKolathur(v, fallbackLat, addr) ? undefined : v;

  // Prefer urban/suburban locality (e.g. Ponmar) before obscure revenue villages (e.g. Kolathur 600127)
  const area = pickCleanLocality([
    filterMisleading(addr?.neighbourhood),
    filterMisleading(addr?.quarter),
    filterMisleading(addr?.residential),
    filterMisleading(addr?.locality),
    filterMisleading(addr?.suburb),
    filterMisleading(addr?.hamlet),
    filterMisleading(addr?.village),
    addr?.road,
    addr?.city_district,
    addr?.town,
    addr?.county,
  ]);
  const city =
    normalizeCityName(addr?.city) ||
    normalizeCityName(addr?.town) ||
    normalizeCityName(addr?.state_district) ||
    normalizeCityName(addr?.county) ||
    normalizeCityName(addr?.state) ||
    "";

  if (!area && !city) {
    const { zone: nearest, distKm } = findNearestChennaiZone(fallbackLat, fallbackLng);
    if (distKm <= 35) {
      return {
        area: `${nearest.label} Area`,
        city: "Chennai",
        label: `${nearest.label} Area, Chennai`,
      };
    }
    return {
      area: "Current location",
      city: `${fallbackLat.toFixed(3)}, ${fallbackLng.toFixed(3)}`,
      label: `Current location (${fallbackLat.toFixed(3)}, ${fallbackLng.toFixed(3)})`,
    };
  }

  const finalArea = area || city;
  const finalCity = city || finalArea;
  const label = finalArea === finalCity ? finalArea : `${finalArea}, ${finalCity}`;
  return { area: finalArea, city: finalCity, label };
}

async function detectIpLocation(req: NextRequest): Promise<GeoResult> {
  // 1. Prefer zero-latency per-visitor Vercel Edge geo headers in production
  const edgeLat = Number(req.headers.get("x-vercel-ip-latitude"));
  const edgeLng = Number(req.headers.get("x-vercel-ip-longitude"));
  if (
    Number.isFinite(edgeLat) &&
    Number.isFinite(edgeLng) &&
    (edgeLat !== 0 || edgeLng !== 0)
  ) {
    const cityHeader = decodeHeaderText(req.headers.get("x-vercel-ip-city"));
    const regionHeader = decodeHeaderText(
      req.headers.get("x-vercel-ip-country-region")
    );
    const { zone: nearest, distKm } = findNearestChennaiZone(edgeLat, edgeLng);
    const area =
      cityHeader || (distKm <= 35 ? nearest.label : regionHeader || "Current area");
    const city = cityHeader || (distKm <= 35 ? "Chennai" : regionHeader || "India");
    const label = area === city ? area : `${area}, ${city}`;
    return {
      label,
      area,
      city,
      lat: edgeLat,
      lng: edgeLng,
      source: "ip",
    };
  }

  // 2. Query external IP geo specifically for the client's public IP (never cache server IP globally)
  const clientIp = extractClientIp(req);
  const cacheKey = clientIp ? `ip-loc:${clientIp}` : "ip-loc:local-dev";
  const cached = getCached<GeoResult>(cacheKey);
  if (cached) return cached;

  const ipwhoUrl = clientIp
    ? `https://ipwho.is/${encodeURIComponent(clientIp)}`
    : "https://ipwho.is/";
  try {
    const res = await fetch(ipwhoUrl, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const d = (await res.json()) as {
        success?: boolean;
        city?: string;
        region?: string;
        latitude?: number;
        longitude?: number;
      };
      if (
        d.success !== false &&
        typeof d.latitude === "number" &&
        typeof d.longitude === "number"
      ) {
        const area = d.city || d.region || "Current area";
        const city = d.city || d.region || "India";
        const label =
          d.city && d.region && d.city !== d.region
            ? `${d.city}, ${d.region}`
            : area;
        const result: GeoResult = {
          label,
          area,
          city,
          lat: d.latitude,
          lng: d.longitude,
          source: "ip",
        };
        setCached(cacheKey, result);
        return result;
      }
    }
  } catch {
    // Try secondary IP geolocation provider
  }

  const ipapiUrl = clientIp
    ? `https://ipapi.co/${encodeURIComponent(clientIp)}/json/`
    : "https://ipapi.co/json/";
  try {
    const res = await fetch(ipapiUrl, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(4500),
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
        const city = d.city || d.region || "India";
        const label =
          d.city && d.region && d.city !== d.region
            ? `${d.city}, ${d.region}`
            : area;
        const result: GeoResult = {
          label,
          area,
          city,
          lat: d.latitude,
          lng: d.longitude,
          source: "ip",
        };
        setCached(cacheKey, result);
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
      const result = await detectIpLocation(req);
      return NextResponse.json(
        { ...result, source: result.source ?? "ip" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (q) {
      const cacheKey = `q:${q.toLowerCase()}`;
      const cached = getCached<GeoResult[]>(cacheKey);
      if (cached) {
        return NextResponse.json({ results: cached });
      }

      const ql = q.toLowerCase();
      const localMatches = FALLBACK_PLACES.filter(
        (p) =>
          p.label.toLowerCase().includes(ql) ||
          p.area.toLowerCase().includes(ql) ||
          p.city.toLowerCase().includes(ql)
      );

      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
          q
        )}&format=json&addressdetails=1&limit=5&countrycodes=in&viewbox=79.90,13.30,80.36,12.65`;
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(6000),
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
            const cleanName = stripMunicipalPrefix(it.name);
            const label =
              cleanName && !fmt.label.startsWith(cleanName)
                ? `${cleanName}, ${fmt.city}`
                : fmt.label;
            return {
              label,
              area: cleanName || fmt.area,
              city: fmt.city,
              lat,
              lng,
              displayName: it.display_name,
            };
          });
          const merged = [
            ...localMatches,
            ...results.filter(
              (r) =>
                !localMatches.some(
                  (m) =>
                    m.area.toLowerCase() === r.area.toLowerCase() ||
                    straightKm(m.lat, m.lng, r.lat, r.lng) < 1.2
                )
            ),
          ].slice(0, 6);
          if (merged.length > 0) {
            setCached(cacheKey, merged);
            return NextResponse.json({ results: merged });
          }
        }
      } catch {
        // Try Photon search fallback below
      }

      try {
        const photonRes = await fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lat=13.08&lon=80.27`,
          {
            headers: { "User-Agent": USER_AGENT },
            signal: AbortSignal.timeout(5000),
          }
        );
        if (photonRes.ok) {
          const pData = (await photonRes.json()) as {
            features?: Array<{
              geometry?: { coordinates?: [number, number] };
              properties?: {
                name?: string;
                district?: string;
                locality?: string;
                city?: string;
                state?: string;
                countrycode?: string;
              };
            }>;
          };
          const photonResults: GeoResult[] = (pData.features ?? [])
            .filter(
              (f) =>
                !f.properties?.countrycode ||
                f.properties.countrycode.toUpperCase() === "IN"
            )
            .map((f) => {
              const lng = Number(f.geometry?.coordinates?.[0] ?? 80.2367);
              const lat = Number(f.geometry?.coordinates?.[1] ?? 12.9369);
              const area =
                pickCleanLocality([
                  f.properties?.locality,
                  f.properties?.district,
                  f.properties?.name,
                  f.properties?.city,
                ]) || q;
              const city =
                stripMunicipalPrefix(f.properties?.city) ||
                stripMunicipalPrefix(f.properties?.state) ||
                "Chennai";
              const label = area === city ? area : `${area}, ${city}`;
              return { label, area, city, lat, lng, displayName: label };
            });
          if (photonResults.length > 0) {
            setCached(cacheKey, photonResults);
            return NextResponse.json({ results: photonResults });
          }
        }
      } catch {
        // Fallback to built-in Indian places list
      }

      return NextResponse.json({ results: localMatches });
    }

    if (latStr && lngStr) {
      const lat = Number(latStr);
      const lng = Number(lngStr);
      if (
        Number.isNaN(lat) ||
        Number.isNaN(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
      ) {
        return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
      }
      const landmark = resolveChennaiLandmark(lat, lng);
      if (landmark) {
        return NextResponse.json(landmark);
      }

      const cacheKey = `rev:${lat.toFixed(3)},${lng.toFixed(3)}`;
      const cached = getCached<GeoResult>(cacheKey);
      if (cached) {
        return NextResponse.json({ ...cached, lat, lng });
      }

      // 1. Nominatim reverse (prefers neighborhood/locality over municipal Zone numbers)
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&zoom=18`;
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            display_name?: string;
            address?: NominatimAddress;
          };
          const fmt = formatLocationLabel(data.address, lat, lng);
          if (fmt.area !== "Current location") {
            const result: GeoResult = {
              ...fmt,
              lat,
              lng,
              displayName: data.display_name ?? fmt.label,
            };
            setCached(cacheKey, result);
            return NextResponse.json(result);
          }
        }
      } catch {
        // Fall through to Photon reverse
      }

      // 2. Photon reverse (OpenStreetMap mirror without strict single-IP 429 limits)
      try {
        const photonRes = await fetch(
          `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`,
          {
            headers: { "User-Agent": USER_AGENT },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (photonRes.ok) {
          const pData = (await photonRes.json()) as {
            features?: Array<{
              properties?: {
                name?: string;
                street?: string;
                locality?: string;
                district?: string;
                county?: string;
                city?: string;
                state?: string;
              };
            }>;
          };
          const props = pData.features?.[0]?.properties;
          const safeDistrict = isMisleadingSouthKolathur(props?.district, lat)
            ? undefined
            : props?.district;
          const safeName = /^(main gate|gate)\b/i.test(props?.name ?? "")
            ? undefined
            : props?.name;
          const area = pickCleanLocality([
            props?.locality,
            safeDistrict,
            safeName,
            props?.street,
            props?.county,
            props?.city,
          ]);
          const city =
            normalizeCityName(props?.city) ||
            normalizeCityName(props?.county) ||
            normalizeCityName(props?.state) ||
            "";
          if (area || city) {
            const finalArea = area || city;
            const finalCity = city || finalArea;
            const label =
              finalArea === finalCity ? finalArea : `${finalArea}, ${finalCity}`;
            const result: GeoResult = {
              area: finalArea,
              city: finalCity,
              label,
              lat,
              lng,
              displayName: label,
            };
            setCached(cacheKey, result);
            return NextResponse.json(result);
          }
        }
      } catch {
        // Fall through to BigDataCloud
      }

      // 3. BigDataCloud client reverse geocoder
      try {
        const bdcRes = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
          {
            headers: { "User-Agent": USER_AGENT },
            signal: AbortSignal.timeout(4500),
          }
        );
        if (bdcRes.ok) {
          const b = (await bdcRes.json()) as {
            locality?: string;
            city?: string;
            principalSubdivision?: string;
          };
          const area = pickCleanLocality([b.locality, b.city]);
          const city =
            normalizeCityName(b.city) ||
            normalizeCityName(b.principalSubdivision) ||
            "";
          if (area || city) {
            const finalArea = area || city;
            const finalCity = city || finalArea;
            const label =
              finalArea === finalCity ? finalArea : `${finalArea}, ${finalCity}`;
            const result: GeoResult = {
              area: finalArea,
              city: finalCity,
              label,
              lat,
              lng,
              displayName: label,
            };
            setCached(cacheKey, result);
            return NextResponse.json(result);
          }
        }
      } catch {
        // Fall through to corridor / coordinate fallback
      }

      const fallbackFmt = formatLocationLabel(undefined, lat, lng);
      return NextResponse.json({
        ...fallbackFmt,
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

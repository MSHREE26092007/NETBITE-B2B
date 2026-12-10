"use client";

import type { SelectedLocation } from "@/store/location";

export interface DetectedLocationResult {
  location: SelectedLocation;
  method: "gps" | "ip" | "fallback";
  note: string | null;
  accuracyMeters?: number;
}

function buildCityLabel(area: string, city: string): string {
  return city && city !== area ? `${area}, ${city}` : area;
}

async function fetchBrowserIpFallback(): Promise<DetectedLocationResult | null> {
  // 1. ipwho.is client IP lookup
  try {
    const res = await fetch("https://ipwho.is/", {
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
        const area = d.city || d.region || "Current location";
        const city = d.city || d.region || "";
        const label = buildCityLabel(area, d.region || city);
        return {
          location: {
            label,
            area,
            city,
            lat: d.latitude,
            lng: d.longitude,
            isCurrentLocation: true,
            hasUserSelected: true,
            detectionMethod: "ip",
          },
          method: "ip",
          note: `Using network location (${label}).`,
        };
      }
    }
  } catch {
    // Try secondary browser IP lookup below
  }

  // 2. BigDataCloud CORS-friendly client IP geolocator fallback
  try {
    const res = await fetch(
      "https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en",
      { signal: AbortSignal.timeout(4500) }
    );
    if (res.ok) {
      const d = (await res.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        latitude?: number;
        longitude?: number;
      };
      if (typeof d.latitude === "number" && typeof d.longitude === "number") {
        const area = d.locality || d.city || d.principalSubdivision || "Current area";
        const city = d.city || d.principalSubdivision || area;
        const label = buildCityLabel(area, city);
        return {
          location: {
            label,
            area,
            city,
            lat: d.latitude,
            lng: d.longitude,
            isCurrentLocation: true,
            hasUserSelected: true,
            detectionMethod: "ip",
          },
          method: "ip",
          note: `Using network location (${label}).`,
        };
      }
    }
  } catch {
    // Network IP fallback unavailable
  }

  return null;
}

async function fetchIpLocation(): Promise<DetectedLocationResult | null> {
  try {
    const res = await fetch("/api/geocode?ip=1", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        label?: string;
        area?: string;
        city?: string;
        lat?: number;
        lng?: number;
        source?: "ip" | "fallback";
      };
      if (
        typeof data.lat === "number" &&
        typeof data.lng === "number" &&
        data.source !== "fallback"
      ) {
        return {
          location: {
            label: data.label ?? "Current location",
            area: data.area ?? "Current location",
            city: data.city ?? "",
            lat: data.lat,
            lng: data.lng,
            isCurrentLocation: true,
            hasUserSelected: true,
            detectionMethod: "ip",
          },
          method: "ip",
          note: `Using network location (${data.label ?? "Current location"}).`,
        };
      }
    }
  } catch {
    // Try browser-side IP geolocation below
  }

  return await fetchBrowserIpFallback();
}

async function reverseGeocodeCoords(
  lat: number,
  lng: number,
  accuracyMeters?: number
): Promise<DetectedLocationResult> {
  const isGenuineGps = accuracyMeters === undefined || accuracyMeters <= 1500;
  const method: "gps" | "ip" = isGenuineGps ? "gps" : "ip";
  const approxKm =
    accuracyMeters !== undefined
      ? Math.max(1, Math.round(accuracyMeters / 1000))
      : null;
  const buildNote = (label: string): string | null =>
    isGenuineGps
      ? null
      : `Coarse network fix (${label}${approxKm ? `, ~±${approxKm} km` : ""}) — desktop/indoor Wi-Fi lacks GPS. Search VIT Chennai or pick your area below.`;

  try {
    const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
    if (res.ok) {
      const data = (await res.json()) as {
        label?: string;
        area?: string;
        city?: string;
      };
      if (data.area && data.area !== "Current location") {
        const label = data.label ?? buildCityLabel(data.area, data.city ?? "");
        return {
          location: {
            label,
            area: data.area,
            city: data.city ?? "",
            lat,
            lng,
            isCurrentLocation: true,
            hasUserSelected: true,
            detectionMethod: method,
            accuracyMeters,
          },
          method,
          note: buildNote(label),
          accuracyMeters,
        };
      }
    }
  } catch {
    // Fall through to browser direct reverse geocode
  }

  try {
    const bdcRes = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (bdcRes.ok) {
      const b = (await bdcRes.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
      };
      const area = b.locality || b.city || b.principalSubdivision || "";
      const city = b.city || b.principalSubdivision || area;
      if (area) {
        const label = buildCityLabel(area, city);
        return {
          location: {
            label,
            area,
            city,
            lat,
            lng,
            isCurrentLocation: true,
            hasUserSelected: true,
            detectionMethod: method,
            accuracyMeters,
          },
          method,
          note: buildNote(label),
          accuracyMeters,
        };
      }
    }
  } catch {
    // Fallback cleanly to coordinates
  }

  const coordLabel = `Current location (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
  return {
    location: {
      label: coordLabel,
      area: "Current location",
      city: "",
      lat,
      lng,
      isCurrentLocation: true,
      hasUserSelected: true,
      detectionMethod: method,
      accuracyMeters,
    },
    method,
    note: buildNote(coordLabel),
    accuracyMeters,
  };
}

function getGpsPosition(
  timeoutMs: number,
  highAccuracy: boolean,
  maximumAgeMs: number,
  jsGuardPaddingMs = 2000
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("GPS unavailable"));
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("GPS timeout"));
      }
    }, timeoutMs + jsGuardPaddingMs);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(pos);
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs,
        maximumAge: maximumAgeMs,
      }
    );
  });
}

/**
 * Watches briefly when highAccuracy is requested so phones can refine a coarse initial
 * cell/IP fix (~10km) down to a true GPS/Wi-Fi lock (<1km) within a few seconds.
 */
function getBestGpsPosition(
  timeoutMs: number,
  highAccuracy: boolean,
  maximumAgeMs: number,
  jsGuardPaddingMs = 2000
): Promise<GeolocationPosition> {
  if (!highAccuracy || typeof navigator === "undefined" || !navigator.geolocation.watchPosition) {
    return getGpsPosition(timeoutMs, highAccuracy, maximumAgeMs, jsGuardPaddingMs);
  }

  return new Promise((resolve, reject) => {
    let bestPos: GeolocationPosition | null = null;
    let settled = false;
    let refineTimer: number | null = null;
    let watchId: number | null = null;
    let clearRequested = false;

    const cleanup = () => {
      if (refineTimer !== null) window.clearTimeout(refineTimer);
      window.clearTimeout(hardTimer);
      clearRequested = true;
      if (watchId !== null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          // Ignore clearWatch errors
        }
        watchId = null;
      }
    };

    const finish = (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(pos);
    };

    const hardTimer = window.setTimeout(() => {
      if (settled) return;
      if (bestPos) {
        finish(bestPos);
        return;
      }
      settled = true;
      cleanup();
      reject(new Error("GPS timeout"));
    }, timeoutMs + jsGuardPaddingMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (settled) return;
        const acc = Number.isFinite(pos.coords.accuracy)
          ? pos.coords.accuracy
          : 99999;
        if (!bestPos || acc < (bestPos.coords.accuracy ?? 99999)) {
          bestPos = pos;
        }
        // Lock immediately once genuine GPS/Wi-Fi accuracy is <= 800m
        if (acc <= 800) {
          finish(bestPos);
          return;
        }
        // Otherwise wait up to 6.5s for hardware GPS / assisted Wi-Fi refinement
        if (refineTimer === null) {
          refineTimer = window.setTimeout(() => {
            if (bestPos) finish(bestPos);
          }, 6500);
        }
      },
      (err) => {
        if (settled) return;
        if (bestPos) {
          finish(bestPos);
          return;
        }
        settled = true;
        cleanup();
        reject(err);
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: maximumAgeMs,
      }
    );

    if (clearRequested && watchId !== null) {
      try {
        navigator.geolocation.clearWatch(watchId);
      } catch {
        // Ignore clearWatch errors
      }
      watchId = null;
    }
  });
}

async function queryGeolocationPermission(): Promise<PermissionState | "unknown"> {
  if (typeof navigator === "undefined" || !("permissions" in navigator)) {
    return "unknown";
  }
  try {
    const perm = await navigator.permissions.query({ name: "geolocation" });
    return perm.state;
  } catch {
    return "unknown";
  }
}

/**
 * Resolves customer coordinates reliably:
 * - When `promptGps` is false (auto startup), uses GPS only if already permitted,
 *   otherwise silently checks network/IP geolocation without triggering a prompt.
 * - When `promptGps` is true (user tap), checks permission state so users aren't
 *   prematurely timed out while answering the browser Allow dialog, and gracefully
 *   falls back from highAccuracy GPS -> OS/Wi-Fi location -> IP geolocation.
 */
export async function detectCustomerLocation(options?: {
  promptGps?: boolean;
  highAccuracy?: boolean;
}): Promise<DetectedLocationResult | null> {
  const promptGps = options?.promptGps ?? true;
  const highAccuracy = options?.highAccuracy ?? promptGps;
  const permState = await queryGeolocationPermission();

  if (!promptGps && permState !== "granted") {
    return await fetchIpLocation();
  }

  if (typeof window !== "undefined" && !window.isSecureContext) {
    const ipFallback = await fetchIpLocation();
    if (ipFallback) {
      return {
        ...ipFallback,
        note: `GPS requires HTTPS — using network location (${ipFallback.location.label}).`,
      };
    }
    return null;
  }

  if (permState === "denied") {
    const ipFallback = await fetchIpLocation();
    if (ipFallback) {
      return {
        ...ipFallback,
        note: `Location permission is blocked in browser site settings — enable Location in the address bar or search your campus/area directly.`,
      };
    }
    return null;
  }

  // Give the user generous time to click "Allow" if the permission dialog is still "prompt"
  const guardPadding = permState === "prompt" ? 18000 : 2500;

  try {
    let pos: GeolocationPosition;
    const maxAgeMs = promptGps ? 0 : 60000;
    try {
      pos = await getBestGpsPosition(
        highAccuracy ? 12000 : 8000,
        highAccuracy,
        maxAgeMs,
        guardPadding
      );
    } catch (firstErr) {
      const code =
        typeof firstErr === "object" && firstErr !== null && "code" in firstErr
          ? (firstErr as { code?: number }).code
          : undefined;
      // Retry with network / OS Wi-Fi positioning when high-accuracy GPS fails (codes 2/3)
      if (highAccuracy && code !== 1) {
        pos = await getGpsPosition(9000, false, maxAgeMs, 2000);
      } else {
        throw firstErr;
      }
    }

    return await reverseGeocodeCoords(
      pos.coords.latitude,
      pos.coords.longitude,
      Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : undefined
    );
  } catch (err) {
    const errCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: number }).code
        : undefined;
    const reason =
      errCode === 1
        ? "Location permission denied"
        : errCode === 3
          ? "Browser GPS timed out"
          : "Browser GPS unavailable";
    const ipResult = await fetchIpLocation();
    if (ipResult) {
      return {
        ...ipResult,
        note:
          ipResult.method === "ip"
            ? `${reason} — using network location (${ipResult.location.label}).`
            : `${reason} — search your area or city below.`,
      };
    }
    return null;
  }
}

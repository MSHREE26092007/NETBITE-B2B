"use client";

import type { SelectedLocation } from "@/store/location";

export interface DetectedLocationResult {
  location: SelectedLocation;
  method: "gps" | "ip" | "fallback";
  note: string | null;
  accuracyMeters?: number;
}

async function fetchIpLocation(): Promise<DetectedLocationResult | null> {
  try {
    const res = await fetch("/api/geocode?ip=1");
    if (!res.ok) return null;
    const data = (await res.json()) as {
      label?: string;
      area?: string;
      city?: string;
      lat?: number;
      lng?: number;
      source?: "ip" | "fallback";
    };
    if (typeof data.lat !== "number" || typeof data.lng !== "number") {
      return null;
    }
    const isIp = data.source !== "fallback";
    return {
      location: {
        label: data.label ?? "Current location",
        area: data.area ?? "Current location",
        city: data.city ?? "",
        lat: data.lat,
        lng: data.lng,
        isCurrentLocation: isIp,
        hasUserSelected: isIp,
      },
      method: isIp ? "ip" : "fallback",
      note: isIp
        ? `Using network location (${data.label ?? "Current location"}).`
        : "Using default area (network location unavailable).",
    };
  } catch {
    return null;
  }
}

async function reverseGeocodeCoords(
  lat: number,
  lng: number,
  accuracyMeters?: number
): Promise<DetectedLocationResult> {
  try {
    const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
    const data = (await res.json()) as {
      label?: string;
      area?: string;
      city?: string;
    };
    return {
      location: {
        label:
          data.label ?? `Current location (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        area: data.area ?? "Current location",
        city: data.city ?? "",
        lat,
        lng,
        isCurrentLocation: true,
        hasUserSelected: true,
      },
      method: "gps",
      note: null,
      accuracyMeters,
    };
  } catch {
    return {
      location: {
        label: `Current location (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        area: "Current location",
        city: "",
        lat,
        lng,
        isCurrentLocation: true,
        hasUserSelected: true,
      },
      method: "gps",
      note: null,
      accuracyMeters,
    };
  }
}

function getGpsPosition(
  timeoutMs = 5500,
  highAccuracy = false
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
    }, timeoutMs + 500);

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
        maximumAge: highAccuracy ? 15000 : 120000,
      }
    );
  });
}

/**
 * Resolves customer coordinates automatically.
 * When `promptGps` is false (auto startup), uses GPS only if already permitted,
 * otherwise silently tries IP geolocation without triggering a browser permission prompt.
 */
export async function detectCustomerLocation(options?: {
  promptGps?: boolean;
  highAccuracy?: boolean;
}): Promise<DetectedLocationResult | null> {
  const promptGps = options?.promptGps ?? true;
  const highAccuracy = options?.highAccuracy ?? promptGps;

  let canUseGps = promptGps;
  if (!promptGps && typeof navigator !== "undefined" && "permissions" in navigator) {
    try {
      const perm = await navigator.permissions.query({ name: "geolocation" });
      canUseGps = perm.state === "granted";
    } catch {
      canUseGps = false;
    }
  }

  if (canUseGps) {
    try {
      const pos = await getGpsPosition(highAccuracy ? 6000 : 4500, highAccuracy);
      return await reverseGeocodeCoords(
        pos.coords.latitude,
        pos.coords.longitude,
        Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : undefined
      );
    } catch (err) {
      const denied =
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: number }).code === 1;
      const reason = denied
        ? "Browser GPS permission denied"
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

  return await fetchIpLocation();
}

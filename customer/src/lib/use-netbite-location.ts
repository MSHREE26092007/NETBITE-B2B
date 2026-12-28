"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDeliveryZone, useSelectedZone } from "@/store/delivery-zone";
import { detectCustomerLocation } from "@/lib/client-location";
import {
  findNearestChennaiZone,
  type ChennaiZone,
} from "@/lib/netbite-data";

export interface GeocodeSearchCandidate {
  label: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
  displayName?: string;
}

export interface LocationFeedback {
  type: "gps" | "ip" | "error";
  message: string;
}

function buildZoneFromCoords(params: {
  id: "current" | "custom";
  area: string;
  city: string;
  lat: number;
  lng: number;
  method: "gps" | "ip" | "search";
  accuracyMeters?: number;
}): ChennaiZone {
  const { zone: nearest, distKm } = findNearestChennaiZone(params.lat, params.lng);
  const cleanArea =
    params.area && params.area !== "Current area"
      ? params.area
      : params.city || `${nearest.label} Area`;
  const cityPart =
    params.city && params.city !== cleanArea ? params.city : "Chennai";

  const corridorNote =
    distKm <= 35
      ? `${cityPart} · ${distKm} km from ${nearest.label} hub`
      : `${cityPart} · ${distKm} km from Chennai hubs`;

  return {
    id: params.id,
    label: cleanArea,
    landmark: corridorNote,
    lat: params.lat,
    lng: params.lng,
    isDetected: params.method === "gps" || params.method === "ip",
    detectionMethod: params.method,
    accuracyMeters: params.accuracyMeters,
    nearestCorridor: nearest.label,
    nearestDistKm: distKm,
  };
}

/**
 * Shared NetBite location hook:
 * - SSR-safe initial state (defaults to OMR corridor)
 * - Auto-locks GPS on mount only if geolocation permission is already granted
 * - Exposes explicit `detectCurrentLocation` (GPS + reverse geocode -> IP fallback) & place search
 */
export function useNetBiteLocation() {
  const selectedZone = useSelectedZone();
  const setSelectedZone = useDeliveryZone(s => s.select);
  const [detecting, setDetecting] = useState(false);
  const [feedback, setFeedback] = useState<LocationFeedback | null>(null);
  const userTouchedRef = useRef(false);

  const applyDetectedResult = useCallback(
    (res: Awaited<ReturnType<typeof detectCustomerLocation>>): boolean => {
      if (!res || res.method === "fallback") {
        return false;
      }

      const nextZone = buildZoneFromCoords({
        id: "current",
        area: res.location.area,
        city: res.location.city,
        lat: res.location.lat,
        lng: res.location.lng,
        method: res.method,
        accuracyMeters: res.accuracyMeters,
      });

      setSelectedZone(nextZone);

      if (res.method === "gps") {
        setFeedback({
          type: "gps",
          message: res.accuracyMeters
            ? `GPS locked (${nextZone.label}, ±${res.accuracyMeters} m)`
            : `GPS locked (${nextZone.label})`,
        });
      } else {
        setFeedback({
          type: "ip",
          message:
            res.note ??
            `Estimated via network (${res.location.label}). Allow GPS for pinpoint accuracy.`,
        });
      }
      return true;
    },
    [setSelectedZone]
  );

  // Auto-detect quietly on startup ONLY if GPS permission is already granted (zero unexpected popups)
  useEffect(() => {
    if (useDeliveryZone.getState().zone || typeof window === "undefined" || !("permissions" in navigator)) return;
    let cancelled = false;

    navigator.permissions
      .query({ name: "geolocation" })
      .then(async (perm) => {
        if (cancelled || userTouchedRef.current || perm.state !== "granted") return;
        const res = await detectCustomerLocation({ promptGps: false });
        if (!cancelled && !userTouchedRef.current && res?.method === "gps") {
          applyDetectedResult(res);
        }
      })
      .catch(() => {
        // Permissions API unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [applyDetectedResult]);

  const detectCurrentLocation = useCallback(async (): Promise<boolean> => {
    userTouchedRef.current = true;
    setDetecting(true);
    setFeedback(null);

    try {
      const res = await detectCustomerLocation({
        promptGps: true,
        highAccuracy: true,
      });

      if (applyDetectedResult(res)) {
        return true;
      }

      setFeedback({
        type: "error",
        message:
          res?.note ??
          "Could not access browser GPS. Enable location permission or search your area below.",
      });
      return false;
    } catch {
      setFeedback({
        type: "error",
        message: "Location detection failed. Search any Chennai area or pick a corridor.",
      });
      return false;
    } finally {
      setDetecting(false);
    }
  }, [applyDetectedResult]);

  const selectPresetZone = useCallback((zone: ChennaiZone) => {
    userTouchedRef.current = true;
    setFeedback(null);
    setSelectedZone(zone);
  }, [setSelectedZone]);

  const selectSearchedPlace = useCallback((place: GeocodeSearchCandidate) => {
    userTouchedRef.current = true;
    setFeedback(null);
    setSelectedZone(
      buildZoneFromCoords({
        id: "custom",
        area: place.area,
        city: place.city,
        lat: place.lat,
        lng: place.lng,
        method: "search",
      })
    );
  }, [setSelectedZone]);

  const searchLocations = useCallback(
    async (query: string): Promise<GeocodeSearchCandidate[]> => {
      const trimmed = query.trim();
      if (!trimmed) return [];
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: GeocodeSearchCandidate[] };
      return data.results ?? [];
    },
    []
  );

  return {
    selectedZone,
    detecting,
    feedback,
    clearFeedback: () => setFeedback(null),
    detectCurrentLocation,
    selectPresetZone,
    selectSearchedPlace,
    searchLocations,
  };
}

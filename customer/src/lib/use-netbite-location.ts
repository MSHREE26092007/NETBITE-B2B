"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LocationProbeSnapshot } from "@/components/LocationAccuracyMap";
import { detectCustomerLocation } from "@/lib/client-location";
import {
  CHENNAI_ZONES,
  findNearestChennaiZone,
  type ChennaiZone,
} from "@/lib/netbite-data";
import { useLocationStore } from "@/store/location";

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
  const isPlaceholderArea =
    !params.area ||
    params.area === "Current area" ||
    params.area === "Current location";
  const isCoordCity =
    !params.city || /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(params.city);

  const cleanArea = !isPlaceholderArea
    ? params.area
    : !isCoordCity
      ? params.city
      : `${nearest.label} Area`;
  const cityPart = !isCoordCity
    ? params.city !== cleanArea
      ? params.city
      : distKm <= 35
        ? "Chennai"
        : params.city
    : distKm <= 35
      ? "Chennai"
      : `${params.lat.toFixed(2)}, ${params.lng.toFixed(2)}`;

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
 * - SSR-safe initial state (defaults to OMR corridor before client mount)
 * - Restores saved selection from Zustand store
 * - On first visit (or GPS permission already granted), auto-detects GPS -> Edge/IP location
 * - Exposes explicit `detectCurrentLocation` (GPS + reverse geocode -> IP fallback) & place search
 */
export function useNetBiteLocation() {
  const [selectedZone, setSelectedZone] = useState<ChennaiZone>(CHENNAI_ZONES[2]); // OMR SSR baseline
  const [detecting, setDetecting] = useState(false);
  const [feedback, setFeedback] = useState<LocationFeedback | null>(null);
  const [lastProbe, setLastProbe] = useState<LocationProbeSnapshot | null>(null);
  const userTouchedRef = useRef(false);

  const applyDetectedResult = useCallback(
    (
      res: Awaited<ReturnType<typeof detectCustomerLocation>>,
      options?: { silent?: boolean; allowCoarse?: boolean; recordProbe?: boolean }
    ): boolean => {
      if (!res || res.method === "fallback") {
        return false;
      }

      const isCoarseFix =
        res.method === "ip" ||
        (typeof res.accuracyMeters === "number" && res.accuracyMeters > 2000);

      if (options?.recordProbe) {
        setLastProbe({
          label: res.location.label,
          lat: res.location.lat,
          lng: res.location.lng,
          method: res.method,
          accuracyMeters: res.accuracyMeters,
          rejectedAsCoarse: isCoarseFix && !options?.allowCoarse,
        });
      }

      // Never lock a coarse ISP POP (often 15-50km off on Wi-Fi/laptops) over the user's area
      if (isCoarseFix && !options?.allowCoarse) {
        if (!options?.silent) {
          const approxKm =
            typeof res.accuracyMeters === "number"
              ? Math.max(1, Math.round(res.accuracyMeters / 1000))
              : null;
          setFeedback({
            type: "error",
            message: `Device only gave a coarse network estimate (${res.location.label}${
              approxKm ? `, ~±${approxKm} km` : ""
            }). Tap your Campus Hub (VIT Chennai / SRM) or search your exact locality below instead.`,
          });
        }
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
      useLocationStore.getState().setLocation({
        label: nextZone.label,
        area: nextZone.label,
        city: res.location.city || "Chennai",
        lat: nextZone.lat,
        lng: nextZone.lng,
        isCurrentLocation: true,
        hasUserSelected: true,
        detectionMethod: res.method,
        accuracyMeters: res.accuracyMeters,
      });

      if (!options?.silent) {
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
              `Estimated via network (${res.location.label}). Search your area if inaccurate.`,
          });
        }
      }
      return true;
    },
    []
  );

  // Restore saved location or auto-detect genuine GPS (never auto-locking coarse ISP IP)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const stored = useLocationStore.getState().location;

    if (stored.hasUserSelected) {
      const isCoarseAccuracy =
        stored.isCurrentLocation &&
        (stored.detectionMethod === "ip" ||
          (typeof stored.accuracyMeters === "number" && stored.accuracyMeters > 2000));
      const isMisleadingCachedKolathur =
        stored.lat < 12.98 && /kolathur/i.test(`${stored.label} ${stored.area}`);

      // Purge inaccurate cached ISP estimates instead of locking 40-50 km off
      if (isCoarseAccuracy || (stored.isCurrentLocation && isMisleadingCachedKolathur)) {
        useLocationStore.getState().setLocation({
          label: CHENNAI_ZONES[2].label,
          area: CHENNAI_ZONES[2].label,
          city: "Chennai",
          lat: CHENNAI_ZONES[2].lat,
          lng: CHENNAI_ZONES[2].lng,
          isCurrentLocation: false,
          hasUserSelected: false,
        });
      } else {
        const matchedPreset = !stored.isCurrentLocation
          ? CHENNAI_ZONES.find(
              (z) =>
                z.label.toLowerCase() === stored.label.toLowerCase() &&
                Math.abs(z.lat - stored.lat) < 0.005 &&
                Math.abs(z.lng - stored.lng) < 0.005
            )
          : undefined;
        const cleanedCity = /^chennai metropolitan area$/i.test(stored.city)
          ? "Chennai"
          : stored.city;
        const restoredMethod = stored.detectionMethod ?? (stored.isCurrentLocation ? "gps" : "search");
        const restored =
          matchedPreset ??
          buildZoneFromCoords({
            id: stored.isCurrentLocation ? "current" : "custom",
            area: stored.area || stored.label,
            city: cleanedCity,
            lat: stored.lat,
            lng: stored.lng,
            method: restoredMethod,
            accuracyMeters: stored.accuracyMeters,
          });
        let cancelled = false;
        queueMicrotask(() => {
          if (cancelled) return;
          setSelectedZone(restored);
          if (restored.label !== stored.label) {
            useLocationStore.getState().setLocation({
              ...stored,
              area: restored.label,
              label: restored.label,
              city: cleanedCity,
              detectionMethod: restoredMethod,
            });
          }
        });
        if (!stored.isCurrentLocation) {
          userTouchedRef.current = true;
          return () => {
            cancelled = true;
          };
        }
      }
    }

    // Quiet auto-detection on startup: only apply if browser already granted accurate GPS (<= 2 km)
    detectCustomerLocation({ promptGps: false }).then((res) => {
      if (cancelled || userTouchedRef.current || !res) return;
      if (res.method === "gps" && (res.accuracyMeters ?? 0) <= 2000) {
        applyDetectedResult(res, { silent: !stored.hasUserSelected });
      }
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

      if (applyDetectedResult(res, { recordProbe: true })) {
        return true;
      }

      setFeedback((prev) =>
        prev ?? {
          type: "error",
          message:
            res?.note ??
            "Could not get an accurate GPS fix. Allow Location permission or pick VIT Chennai / search your exact area below.",
        }
      );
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
    setLastProbe(null);
    setSelectedZone(zone);
    useLocationStore.getState().setLocation({
      label: zone.label,
      area: zone.label,
      city: "Chennai",
      lat: zone.lat,
      lng: zone.lng,
      isCurrentLocation: false,
      hasUserSelected: true,
      detectionMethod: "search",
    });
  }, []);

  const selectSearchedPlace = useCallback((place: GeocodeSearchCandidate) => {
    userTouchedRef.current = true;
    setFeedback(null);
    setLastProbe(null);
    const nextZone = buildZoneFromCoords({
      id: "custom",
      area: place.area,
      city: place.city,
      lat: place.lat,
      lng: place.lng,
      method: "search",
    });
    setSelectedZone(nextZone);
    useLocationStore.getState().setLocation({
      label: nextZone.label,
      area: nextZone.label,
      city: place.city || "Chennai",
      lat: nextZone.lat,
      lng: nextZone.lng,
      isCurrentLocation: false,
      hasUserSelected: true,
      detectionMethod: "search",
    });
  }, []);

  const pickMapCoordinates = useCallback((lat: number, lng: number) => {
    userTouchedRef.current = true;
    setLastProbe(null);
    const initialZone = buildZoneFromCoords({
      id: "custom",
      area: "Pinned Spot",
      city: "Chennai",
      lat,
      lng,
      method: "search",
    });
    setSelectedZone(initialZone);
    useLocationStore.getState().setLocation({
      label: initialZone.label,
      area: initialZone.label,
      city: "Chennai",
      lat,
      lng,
      isCurrentLocation: false,
      hasUserSelected: true,
      detectionMethod: "search",
    });
    setFeedback({
      type: "gps",
      message: `Pinned exact drop spot (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    });

    fetch(`/api/geocode?lat=${lat}&lng=${lng}`)
      .then((r) =>
        r.ok
          ? (r.json() as Promise<{ area?: string; city?: string; label?: string }>)
          : null
      )
      .then((g) => {
        if (!g?.area || g.area === "Current location") return;
        const resolvedZone = buildZoneFromCoords({
          id: "custom",
          area: g.area,
          city: g.city || "Chennai",
          lat,
          lng,
          method: "search",
        });
        setSelectedZone(resolvedZone);
        useLocationStore.getState().setLocation({
          label: resolvedZone.label,
          area: resolvedZone.label,
          city: g.city || "Chennai",
          lat,
          lng,
          isCurrentLocation: false,
          hasUserSelected: true,
          detectionMethod: "search",
        });
        setFeedback({
          type: "gps",
          message: `Pinned ${resolvedZone.label} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        });
      })
      .catch(() => {
        // Keep exact coordinate pin even if reverse geocode fails
      });
  }, []);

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
    lastProbe,
    clearFeedback: () => setFeedback(null),
    detectCurrentLocation,
    pickMapCoordinates,
    selectPresetZone,
    selectSearchedPlace,
    searchLocations,
  };
}

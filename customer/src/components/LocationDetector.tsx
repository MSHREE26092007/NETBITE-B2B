"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  Compass,
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import {
  calcZoneDistanceKm,
  CHENNAI_ZONES,
  type ChennaiZone,
} from "@/lib/netbite-data";
import type {
  GeocodeSearchCandidate,
  LocationFeedback,
} from "@/lib/use-netbite-location";
import {
  LocationAccuracyMap,
  type LocationProbeSnapshot,
} from "@/components/LocationAccuracyMap";

interface LocationDetectorProps {
  selectedZone: ChennaiZone;
  detecting: boolean;
  feedback: LocationFeedback | null;
  lastProbe?: LocationProbeSnapshot | null;
  onDetectCurrent: () => Promise<boolean>;
  onPickCoords?: (lat: number, lng: number) => void;
  onSelectPreset: (zone: ChennaiZone) => void;
  onSelectPlace: (place: GeocodeSearchCandidate) => void;
  onSearchLocations: (query: string) => Promise<GeocodeSearchCandidate[]>;
}

const POPOVER_SPRING = { type: "spring" as const, stiffness: 360, damping: 28, mass: 0.65 };

export function LocationDetector({
  selectedZone,
  detecting,
  feedback,
  lastProbe,
  onDetectCurrent,
  onPickCoords,
  onSelectPreset,
  onSelectPlace,
  onSearchLocations,
}: LocationDetectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeSearchCandidate[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onExternalOpen = () => setOpen(true);
    window.addEventListener("netbite_open_location_detector", onExternalOpen);
    return () => {
      window.removeEventListener("netbite_open_location_detector", onExternalOpen);
    };
  }, []);

  // Close on click outside or Escape key
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleQuickDetect() {
    setOpen(true);
    setResults([]);
    setSearchError(null);
    await onDetectCurrent();
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await onSearchLocations(query);
      setResults(found);
      if (found.length === 0) {
        setSearchError("No matching Chennai / India areas found. Try another locality.");
      }
    } catch {
      setSearchError("Search temporarily unavailable. Pick a Chennai corridor below.");
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const found = await onSearchLocations(trimmed);
        if (cancelled) return;
        setResults(found);
        if (found.length === 0) {
          setSearchError("No matching Chennai / India areas found. Try another locality.");
        }
      } catch {
        if (!cancelled) {
          setSearchError("Search temporarily unavailable. Pick a Chennai corridor below.");
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, onSearchLocations]);

  const isGpsActive =
    selectedZone.isDetected &&
    selectedZone.detectionMethod === "gps" &&
    (!selectedZone.accuracyMeters || selectedZone.accuracyMeters <= 1500);
  const isIpActive =
    selectedZone.isDetected && !isGpsActive;

  return (
    <div ref={containerRef} className="relative flex min-w-0 items-center gap-1.5">
      {/* Main Location Pill */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Choose or detect delivery location"
        className={`flex min-w-0 max-w-full items-center gap-1.5 rounded-full border bg-[#161616] px-2 py-1.5 text-xs font-medium text-white transition sm:gap-2 sm:px-3 ${
          isGpsActive
            ? "border-[#B8FF3B]/60 shadow-[0_0_16px_rgba(184,255,59,0.16)]"
            : "border-[#262626] hover:border-[#B8FF3B]/60"
        }`}
      >
        {isGpsActive ? (
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B8FF3B] opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#B8FF3B]" />
          </span>
        ) : (
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF5A1F]" />
        )}

        <span className="min-w-0 truncate sm:max-w-[140px]">
          {selectedZone.label}
        </span>

        {selectedZone.accuracyMeters && isGpsActive ? (
          <span className="hidden rounded-full bg-[#B8FF3B]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B] lg:inline">
            GPS ±{selectedZone.accuracyMeters}m
          </span>
        ) : (
          <span className="hidden max-w-[140px] truncate text-[#A1A1AA] lg:inline">
            · {selectedZone.landmark.split("·")[0].trim()}
          </span>
        )}

        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#A1A1AA] transition-transform duration-150 ${
            open ? "rotate-180 text-[#B8FF3B]" : ""
          }`}
        />
      </button>

      {/* One-Tap Quick Current Location Button (Desktop / Tablet; mobile taps pill to open detector) */}
      <button
        type="button"
        onClick={handleQuickDetect}
        disabled={detecting}
        title="Detect current GPS location"
        aria-label="Detect current location"
        className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border transition active:scale-95 sm:inline-flex ${
          isGpsActive
            ? "border-[#B8FF3B]/50 bg-[#B8FF3B]/15 text-[#B8FF3B]"
            : "border-[#262626] bg-[#161616] text-[#B8FF3B] hover:border-[#B8FF3B] hover:bg-[#B8FF3B]/10"
        }`}
      >
        <LocateFixed className={`h-3.5 w-3.5 ${detecting ? "animate-spin" : ""}`} />
      </button>

      {/* Expanded Current Location Detector Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={POPOVER_SPRING}
            className="fixed left-3 right-3 top-[68px] z-50 mx-auto max-h-[84vh] max-w-[384px] overflow-y-auto rounded-2xl border border-[#262626] bg-[#161616] p-3.5 shadow-2xl shadow-black/80 sm:absolute sm:left-0 sm:right-auto sm:top-12 sm:mx-0 sm:w-[376px]"
          >
            {/* Header */}
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                <Compass className="h-3.5 w-3.5 text-[#B8FF3B]" />
                Current Location Detector
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close location detector"
                className="rounded-lg p-1 text-[#A1A1AA] hover:bg-[#262626] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Primary Detect CTA */}
            <button
              type="button"
              onClick={async () => {
                setResults([]);
                setSearchError(null);
                await onDetectCurrent();
              }}
              disabled={detecting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#B8FF3B] px-3.5 py-2.5 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)] transition hover:brightness-105 active:scale-[0.98] disabled:opacity-70"
            >
              <LocateFixed
                className={`h-3.5 w-3.5 ${detecting ? "animate-spin" : ""}`}
              />
              {detecting ? "Locking GPS coordinates…" : "Use My Current GPS Location"}
            </button>

            {/* Live Detected Coordinates Readout */}
            <div className="mt-2.5 rounded-xl border border-[#B8FF3B]/30 bg-[#0D0D0D] p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-bold text-white">
                  <Navigation className="h-3 w-3 shrink-0 text-[#B8FF3B]" />
                  <span className="truncate">{selectedZone.label}</span>
                </span>
                <span className="shrink-0 rounded-full bg-[#B8FF3B]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                  {isGpsActive
                    ? selectedZone.accuracyMeters
                      ? `GPS ±${selectedZone.accuracyMeters}m`
                      : "GPS ACTIVE"
                    : isIpActive
                      ? "NETWORK IP"
                      : "PINNED"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#A1A1AA]">
                {selectedZone.landmark}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#A1A1AA]/80">
                Coords: {selectedZone.lat.toFixed(4)}° N,{" "}
                {selectedZone.lng.toFixed(4)}° E
              </p>
            </div>

            {/* Interactive Location Accuracy Map */}
            <div className="mt-2.5">
              <LocationAccuracyMap
                lat={selectedZone.lat}
                lng={selectedZone.lng}
                label={selectedZone.label}
                accuracyMeters={selectedZone.accuracyMeters}
                detectionMethod={selectedZone.detectionMethod}
                probeAttempt={lastProbe}
                onPickCoords={onPickCoords}
                compact
                theme="dark"
              />
            </div>

            {/* Status Feedback Banner */}
            {feedback && (
              <div
                className={`mt-2.5 rounded-xl border px-2.5 py-2 text-[11px] leading-snug ${
                  feedback.type === "gps"
                    ? "border-[#B8FF3B]/35 bg-[#B8FF3B]/10 text-[#B8FF3B]"
                    : "border-[#FF5A1F]/40 bg-[#FF5A1F]/10 text-[#FF5A1F]"
                }`}
              >
                {feedback.message}
              </div>
            )}

            {/* Search Any Locality */}
            <form onSubmit={handleSearch} className="mt-2.5 flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search VIT Chennai, SRM, OMR, T Nagar…"
                  className="w-full rounded-xl border border-[#262626] bg-[#0D0D0D] py-2 pl-8 pr-2.5 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="shrink-0 rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-2 text-xs font-bold text-white transition hover:border-[#B8FF3B] hover:text-[#B8FF3B] disabled:opacity-50"
              >
                {searching ? "…" : "Find"}
              </button>
            </form>

            {searchError && (
              <p className="mt-2 text-[11px] text-[#FF5A1F]">{searchError}</p>
            )}

            {results.length > 0 && (
              <div className="mt-2 max-h-40 divide-y divide-[#262626] overflow-y-auto rounded-xl border border-[#262626] bg-[#0D0D0D]">
                {results.map((r, idx) => (
                  <button
                    key={`${r.lat}-${r.lng}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectPlace(r);
                      setResults([]);
                      setQuery("");
                      setOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-[#161616]"
                  >
                    <span className="truncate font-semibold text-white">
                      {r.label}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-bold text-[#B8FF3B]">
                      Use →
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick Campus & Tech Hubs */}
            <div className="mt-3 px-0.5 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              Campus &amp; Tech Hubs
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(
                [
                  { label: "VIT Chennai, Chennai", area: "VIT Chennai", city: "Chennai", lat: 12.8422, lng: 80.154 },
                  { label: "SRM Kattankulathur, Chennai", area: "SRM Kattankulathur", city: "Chennai", lat: 12.823, lng: 80.0444 },
                  { label: "Siruseri SIPCOT, Chennai", area: "Siruseri SIPCOT", city: "Chennai", lat: 12.8267, lng: 80.2215 },
                ] satisfies GeocodeSearchCandidate[]
              ).map((hub) => {
                const isActive =
                  selectedZone.label.toLowerCase() === hub.area.toLowerCase();
                return (
                  <button
                    key={hub.area}
                    type="button"
                    onClick={() => {
                      onSelectPlace(hub);
                      setResults([]);
                      setQuery("");
                      setOpen(false);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      isActive
                        ? "border-[#B8FF3B] bg-[#B8FF3B]/15 text-[#B8FF3B]"
                        : "border-[#262626] bg-[#0D0D0D] text-[#E4E4E7] hover:border-[#B8FF3B]/50 hover:text-white"
                    }`}
                  >
                    {hub.area}
                  </button>
                );
              })}
            </div>

            {/* Quick Chennai Delivery Corridors */}
            <div className="mt-3 px-0.5 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              Chennai Delivery Corridors
            </div>
            <div className="mt-1.5 space-y-1">
              {CHENNAI_ZONES.map((z) => {
                const active = z.id === selectedZone.id;
                const distFromCurrent =
                  selectedZone.id !== z.id
                    ? calcZoneDistanceKm(selectedZone.lat, selectedZone.lng, z.lat, z.lng)
                    : null;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(z);
                      setResults([]);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      active
                        ? "bg-[#B8FF3B]/15 text-[#B8FF3B] ring-1 ring-[#B8FF3B]/40"
                        : "text-white hover:bg-[#262626]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-bold">{z.label}</p>
                      <p className="truncate text-[11px] text-[#A1A1AA]">
                        {z.landmark}
                      </p>
                    </div>
                    {active ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#B8FF3B] px-2 py-0.5 text-[10px] font-bold text-[#0D0D0D]">
                        <Check className="h-3 w-3" /> Active
                      </span>
                    ) : distFromCurrent !== null ? (
                      <span className="shrink-0 font-mono text-[10px] text-[#A1A1AA]">
                        {distFromCurrent} km
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

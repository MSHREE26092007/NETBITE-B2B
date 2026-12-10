"use client";

import { useState, type MouseEvent } from "react";
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  LocateFixed,
  Minus,
  Plus,
} from "lucide-react";

export interface LocationProbeSnapshot {
  label: string;
  lat: number;
  lng: number;
  method: "gps" | "ip" | "fallback";
  accuracyMeters?: number;
  rejectedAsCoarse?: boolean;
}

interface LocationAccuracyMapProps {
  lat: number;
  lng: number;
  label: string;
  accuracyMeters?: number;
  detectionMethod?: "gps" | "ip" | "search";
  probeAttempt?: LocationProbeSnapshot | null;
  onPickCoords?: (lat: number, lng: number) => void;
  compact?: boolean;
  theme?: "dark" | "light";
}

export function chooseAccuracyMapZoom(
  accuracyMeters?: number,
  detectionMethod?: "gps" | "ip" | "search"
): number {
  if (typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters)) {
    if (accuracyMeters <= 80) return 17;
    if (accuracyMeters <= 300) return 16;
    if (accuracyMeters <= 1000) return 14;
    if (accuracyMeters <= 3500) return 13;
    if (accuracyMeters <= 12000) return 11;
    return 10;
  }
  return detectionMethod === "ip" ? 11 : 15;
}

export function latLngToWorldPx(
  lat: number,
  lng: number,
  zoom: number
): { x: number; y: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const worldSize = 256 * 2 ** zoom;
  const x = ((lng + 180) / 360) * worldSize;
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return { x, y };
}

export function worldPxToLatLng(
  x: number,
  y: number,
  zoom: number
): { lat: number; lng: number } {
  const worldSize = 256 * 2 ** zoom;
  const wrappedX = ((x % worldSize) + worldSize) % worldSize;
  const lng = (wrappedX / worldSize) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / worldSize;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    lat: Math.round(lat * 100000) / 100000,
    lng: Math.round(lng * 100000) / 100000,
  };
}

export function metersPerPixelAtLat(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

export function formatAccuracyBadge(
  accuracyMeters?: number,
  detectionMethod?: "gps" | "ip" | "search"
): {
  label: string;
  tier: "pinpoint" | "good" | "coarse" | "pinned";
} {
  if (typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters)) {
    const formatted =
      accuracyMeters >= 1000
        ? `±${(accuracyMeters / 1000).toFixed(1)} km`
        : `±${Math.round(accuracyMeters)} m`;
    if (accuracyMeters <= 150) {
      return { label: `Pinpoint ${formatted}`, tier: "pinpoint" };
    }
    if (accuracyMeters <= 1500) {
      return { label: `Area Lock ${formatted}`, tier: "good" };
    }
    return { label: `Coarse Fix ${formatted}`, tier: "coarse" };
  }
  if (detectionMethod === "ip") {
    return { label: "Network Estimate", tier: "coarse" };
  }
  return { label: "Pinned Spot", tier: "pinned" };
}

export function LocationAccuracyMap({
  lat,
  lng,
  label,
  accuracyMeters,
  detectionMethod = "search",
  probeAttempt = null,
  onPickCoords,
  compact = false,
  theme = "dark",
}: LocationAccuracyMapProps) {
  const probeKey = probeAttempt?.rejectedAsCoarse
    ? `${probeAttempt.lat},${probeAttempt.lng}`
    : "";
  const [rawProbeKey, setRawProbeKey] = useState("");
  const inspectRawProbe = Boolean(probeKey && rawProbeKey === probeKey);
  const setInspectRawProbe = (next: boolean) => {
    setRawProbeKey(next ? probeKey : "");
  };

  const showingProbe = Boolean(inspectRawProbe && probeAttempt);
  const viewLat = showingProbe && probeAttempt ? probeAttempt.lat : lat;
  const viewLng = showingProbe && probeAttempt ? probeAttempt.lng : lng;
  const viewLabel = showingProbe && probeAttempt ? probeAttempt.label : label;
  const viewAccuracy =
    showingProbe && probeAttempt ? probeAttempt.accuracyMeters : accuracyMeters;
  const viewMethod: "gps" | "ip" | "search" =
    showingProbe && probeAttempt
      ? probeAttempt.method === "gps"
        ? "gps"
        : "ip"
      : detectionMethod;

  const autoZoom = chooseAccuracyMapZoom(viewAccuracy, viewMethod);
  const viewKey = `${viewLat.toFixed(5)},${viewLng.toFixed(5)},${autoZoom}`;
  const [zoomOverride, setZoomOverride] = useState<{
    key: string;
    zoom: number;
  } | null>(null);
  const zoom = zoomOverride?.key === viewKey ? zoomOverride.zoom : autoZoom;
  const setZoom = (updater: (z: number) => number) => {
    setZoomOverride((prev) => {
      const current = prev?.key === viewKey ? prev.zoom : autoZoom;
      return { key: viewKey, zoom: updater(current) };
    });
  };

  const { x: pxX, y: pxY } = latLngToWorldPx(viewLat, viewLng, zoom);
  const maxTileIdx = 2 ** zoom - 1;
  const tx = Math.floor(pxX / 256);
  const ty = Math.floor(pxY / 256);
  const offsetX = pxX - tx * 256;
  const offsetY = pxY - ty * 256;

  const tiles: Array<{ key: string; url: string | null; col: number; row: number }> = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tileY = ty + dy;
      const tileX = ((tx + dx) % (maxTileIdx + 1) + (maxTileIdx + 1)) % (maxTileIdx + 1);
      const validY = tileY >= 0 && tileY <= maxTileIdx;
      tiles.push({
        key: `${zoom}-${dx}-${dy}`,
        url: validY
          ? `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`
          : null,
        col: dx + 1,
        row: dy + 1,
      });
    }
  }

  const mPerPx = Math.max(0.1, metersPerPixelAtLat(viewLat, zoom));
  const targetMeters =
    typeof viewAccuracy === "number" && Number.isFinite(viewAccuracy)
      ? Math.max(15, viewAccuracy)
      : viewMethod === "ip"
        ? 5000
        : 60;
  const rawRadiusPx = targetMeters / mPerPx;
  const clampedRadiusPx = Math.max(12, Math.min(72, rawRadiusPx));
  const exceedsFrame = rawRadiusPx > 72;

  const accuracyInfo = formatAccuracyBadge(viewAccuracy, viewMethod);
  const isCoarseRing = accuracyInfo.tier === "coarse";
  const ringBorderColor = isCoarseRing ? "#FF5A1F" : "#B8FF3B";
  const ringFillColor = isCoarseRing
    ? "rgba(255, 90, 31, 0.16)"
    : "rgba(184, 255, 59, 0.18)";

  const scaleMeters = Math.round(mPerPx * 48);
  const scaleText =
    scaleMeters >= 1000
      ? `${(scaleMeters / 1000).toFixed(scaleMeters >= 5000 ? 0 : 1)} km`
      : `${Math.max(10, Math.round(scaleMeters / 10) * 10)} m`;

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (!onPickCoords) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const clicked = worldPxToLatLng(pxX + dx, pxY + dy, zoom);
    setInspectRawProbe(false);
    onPickCoords(clicked.lat, clicked.lng);
  }

  const mapHeightClass = compact ? "h-[152px]" : "h-[180px]";
  const isDark = theme === "dark";

  return (
    <div
      className={`overflow-hidden rounded-xl border ${
        isDark
          ? "border-[#262626] bg-[#0D0D0D] text-white"
          : "border-slate-200 bg-slate-50 text-slate-900"
      }`}
    >
      {/* Optional switch when a coarse ISP detection was rejected vs active zone */}
      {probeAttempt?.rejectedAsCoarse && (
        <div
          className={`flex items-center gap-1 border-b px-2 py-1.5 text-[10px] font-semibold ${
            isDark
              ? "border-[#262626] bg-[#161616]"
              : "border-slate-200 bg-slate-100"
          }`}
        >
          <button
            type="button"
            onClick={() => setInspectRawProbe(false)}
            className={`flex-1 rounded-lg px-2 py-1 transition ${
              !inspectRawProbe
                ? isDark
                  ? "bg-[#B8FF3B] text-[#0D0D0D]"
                  : "bg-emerald-600 text-white"
                : isDark
                  ? "text-[#A1A1AA] hover:text-white"
                  : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Active Pin ({label})
          </button>
          <button
            type="button"
            onClick={() => setInspectRawProbe(true)}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 transition ${
              inspectRawProbe
                ? "bg-[#FF5A1F] text-white"
                : isDark
                  ? "text-[#FF5A1F] hover:bg-[#FF5A1F]/15"
                  : "text-amber-700 hover:bg-amber-100"
            }`}
          >
            <AlertTriangle className="h-3 w-3 shrink-0" />
            Detected Fix
          </button>
        </div>
      )}

      {/* Interactive Tile Canvas */}
      <div
        role={onPickCoords ? "button" : undefined}
        tabIndex={onPickCoords ? 0 : undefined}
        aria-label={`Location accuracy map centered on ${viewLabel}`}
        onClick={handleMapClick}
        onKeyDown={(e) => {
          if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(18, z + 1));
          if (e.key === "-") setZoom((z) => Math.max(9, z - 1));
        }}
        className={`relative w-full overflow-hidden select-none ${mapHeightClass} ${
          onPickCoords ? "cursor-crosshair" : ""
        }`}
      >
        {/* Crisp SVG grid fallback under map tiles */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
          aria-hidden="true"
        >
          <defs>
            <pattern id="nb-map-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke={isDark ? "#262626" : "#cbd5e1"}
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#nb-map-grid)" />
        </svg>

        {/* 3x3 OpenStreetMap Tile Layer */}
        <div
          className="pointer-events-none absolute h-[768px] w-[768px]"
          style={{
            left: `calc(50% - ${256 + offsetX}px)`,
            top: `calc(50% - ${256 + offsetY}px)`,
          }}
        >
          {tiles.map((t) =>
            t.url ? (
              <img
                key={t.key}
                src={t.url}
                alt=""
                draggable={false}
                loading="eager"
                className="absolute h-[256px] w-[256px] max-w-none"
                style={{
                  left: `${t.col * 256}px`,
                  top: `${t.row * 256}px`,
                  filter: isDark
                    ? "brightness(0.86) contrast(1.06) saturate(0.88)"
                    : "none",
                }}
              />
            ) : null
          )}
        </div>

        {/* Accuracy Radius Ring */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-300"
          style={{
            width: `${clampedRadiusPx * 2}px`,
            height: `${clampedRadiusPx * 2}px`,
            border: `2px ${exceedsFrame || isCoarseRing ? "dashed" : "solid"} ${ringBorderColor}`,
            backgroundColor: ringFillColor,
            boxShadow: isCoarseRing
              ? "0 0 18px rgba(255, 90, 31, 0.25)"
              : "0 0 18px rgba(184, 255, 59, 0.28)",
          }}
        />

        {/* Center Marker */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {!isCoarseRing && (
            <span
              className="absolute -inset-2 animate-ping rounded-full opacity-50"
              style={{ backgroundColor: ringBorderColor }}
            />
          )}
          <span
            className="relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#0D0D0D] shadow-md"
            style={{ backgroundColor: ringBorderColor }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#0D0D0D]" />
          </span>
        </div>

        {/* Top-Left Accuracy Quality Pill */}
        <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold shadow ${
              isCoarseRing
                ? "bg-[#FF5A1F] text-white"
                : "bg-[#0D0D0D]/88 text-[#B8FF3B] ring-1 ring-[#B8FF3B]/50"
            }`}
          >
            <LocateFixed className="h-2.5 w-2.5" />
            {accuracyInfo.label}
          </span>
          {exceedsFrame && (
            <span className="rounded-full bg-[#0D0D0D]/85 px-2 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
              Radius &gt; viewport
            </span>
          )}
        </div>

        {/* Top-Right Zoom Controls */}
        <div
          className="absolute right-2 top-2 flex flex-col gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Zoom in map"
            onClick={() => setZoom((z) => Math.min(18, z + 1))}
            className="grid h-6 w-6 place-items-center rounded-md border border-[#262626] bg-[#0D0D0D]/90 text-white shadow hover:border-[#B8FF3B] hover:text-[#B8FF3B]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out map"
            onClick={() => setZoom((z) => Math.max(9, z - 1))}
            className="grid h-6 w-6 place-items-center rounded-md border border-[#262626] bg-[#0D0D0D]/90 text-white shadow hover:border-[#B8FF3B] hover:text-[#B8FF3B]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Bottom-Left Scale + Tap-to-Pin Tip */}
        <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded bg-[#0D0D0D]/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
            <span className="inline-block h-1 w-6 border-x border-b border-[#B8FF3B]" />
            {scaleText}
          </span>
          {onPickCoords && (
            <span className="inline-flex items-center gap-1 rounded bg-[#0D0D0D]/85 px-1.5 py-0.5 font-mono text-[9px] text-[#A1A1AA]">
              <Crosshair className="h-2.5 w-2.5 text-[#B8FF3B]" />
              Tap map to pin
            </span>
          )}
        </div>

        {/* Bottom-Right OSM Attribution + Open Link */}
        <div
          className="absolute bottom-2 right-2"
          onClick={(e) => e.stopPropagation()}
        >
          <a
            href={`https://www.openstreetmap.org/?mlat=${viewLat}&mlon=${viewLng}#map=${zoom}/${viewLat}/${viewLng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded bg-[#0D0D0D]/85 px-1.5 py-0.5 font-mono text-[9px] text-[#E4E4E7] hover:text-[#B8FF3B]"
          >
            OSM <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>
      </div>
    </div>
  );
}

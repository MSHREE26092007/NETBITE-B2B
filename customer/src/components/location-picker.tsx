"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Search } from "lucide-react";
import { detectCustomerLocation } from "@/lib/client-location";
import { NEIGHBOURHOODS } from "@/lib/geo";
import type { SelectedLocation } from "@/store/location";

interface GeocodeCandidate {
  label: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
}

export function LocationPicker({
  value,
  onChange,
}: {
  value: SelectedLocation;
  onChange: (v: SelectedLocation) => void;
}) {
  const [locating, setLocating] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GeocodeCandidate[]>([]);
  const autoChecked = useRef(false);

  useEffect(() => {
    if (autoChecked.current || value.hasUserSelected) return;
    autoChecked.current = true;
    let cancelled = false;

    detectCustomerLocation({ promptGps: false }).then((res) => {
      if (cancelled || !res || res.method === "fallback") return;
      onChange(res.location);
      if (res.note) setStatusNote(res.note);
    });

    return () => {
      cancelled = true;
    };
  }, [value.hasUserSelected, onChange]);

  async function detectCurrentLocation() {
    setStatusNote(null);
    setLocating(true);
    try {
      const res = await detectCustomerLocation({ promptGps: true });
      if (res) {
        onChange(res.location);
        setResults([]);
        setStatusNote(res.note);
      } else {
        setStatusNote(
          "Could not auto-detect location. Search your area or city below."
        );
      }
    } finally {
      setLocating(false);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setStatusNote(null);
    try {
      const res = await fetch(
        `/api/geocode?q=${encodeURIComponent(query.trim())}`
      );
      const data = await res.json();
      const found = data.results ?? [];
      setResults(found);
      if (found.length === 0) {
        setStatusNote(
          "No matching locations found in India. Try another area name."
        );
      }
    } catch {
      setStatusNote("Location search failed. Please try again.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-slate-900">
          <MapPin className="h-4 w-4 shrink-0 text-emerald-600" />
          <div className="min-w-0">
            <span className="text-sm font-semibold">Delivering near </span>
            <span className="truncate text-sm font-bold text-emerald-700">
              {value.label}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={detectCurrentLocation}
          disabled={locating}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-600 disabled:opacity-60"
        >
          <LocateFixed
            className={`h-3.5 w-3.5 ${locating ? "animate-spin" : ""}`}
          />
          {locating ? "Locating…" : "Current location"}
        </button>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any area or city (e.g. Bandra Mumbai, T Nagar)…"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
          />
        </div>
        <button
          type="submit"
          disabled={searching}
          className="shrink-0 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {searching ? "…" : "Go"}
        </button>
      </form>

      {results.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50">
          {results.map((r, idx) => (
            <button
              key={`${r.lat}-${r.lng}-${idx}`}
              type="button"
              onClick={() => {
                onChange({
                  label: r.label,
                  area: r.area,
                  city: r.city,
                  lat: r.lat,
                  lng: r.lng,
                  isCurrentLocation: false,
                  hasUserSelected: true,
                });
                setResults([]);
                setQuery("");
                setStatusNote(null);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-emerald-50"
            >
              <span className="font-semibold text-slate-800">{r.label}</span>
              <span className="text-[11px] text-emerald-700">Select →</span>
            </button>
          ))}
        </div>
      )}

      {statusNote && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          {statusNote}
        </p>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {NEIGHBOURHOODS.map((n) => {
          const active =
            !value.isCurrentLocation && value.label.startsWith(n.label);
          return (
            <button
              key={n.label}
              type="button"
              onClick={() => {
                setResults([]);
                setStatusNote(null);
                onChange({
                  label: `${n.label}, Bengaluru`,
                  area: n.label,
                  city: "Bengaluru",
                  lat: n.lat,
                  lng: n.lng,
                  isCurrentLocation: false,
                  hasUserSelected: true,
                });
              }}
              className={
                active
                  ? "shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  : "shrink-0 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              }
            >
              {n.label}
            </button>
          );
        })}
      </div>

      <p className="text-xs text-slate-500">
        {value.isCurrentLocation
          ? `Current location (${value.lat.toFixed(4)}, ${value.lng.toFixed(
              4
            )}) · showing restaurants within 5 km`
          : "Showing partnered + OpenStreetMap nearby restaurants within 5 km"}
      </p>
    </div>
  );
}

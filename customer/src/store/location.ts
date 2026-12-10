"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_LOCATION } from "@/lib/geo";

export interface SelectedLocation {
  label: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
  isCurrentLocation?: boolean;
  hasUserSelected?: boolean;
  detectionMethod?: "gps" | "ip" | "search";
  accuracyMeters?: number;
}

interface LocationState {
  location: SelectedLocation;
  setLocation: (loc: SelectedLocation) => void;
}

export const useLocationStore = create<LocationState>()(
  persist(
    (set) => ({
      location: {
        label: DEFAULT_LOCATION.label,
        area: "OMR",
        city: "Chennai",
        lat: DEFAULT_LOCATION.lat,
        lng: DEFAULT_LOCATION.lng,
        isCurrentLocation: false,
        hasUserSelected: false,
      },
      setLocation: (location) => set({ location }),
    }),
    { name: "netbite-location" }
  )
);

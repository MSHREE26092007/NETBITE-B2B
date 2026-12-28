"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { CHENNAI_ZONES, type ChennaiZone } from "../lib/netbite-data";

interface DeliveryZoneState {
  zone: ChennaiZone | null;
  select: (zone: ChennaiZone) => void;
}

// Remember a preset in this tab. Keep precise GPS and searched coordinates in memory only.
export const useDeliveryZone = create<DeliveryZoneState>()(
  persist(
    (set) => ({ zone: null, select: (zone) => set({ zone }) }),
    {
      name: "netbite-delivery-zone",
      storage: createJSONStorage(() => sessionStorage),
      partialize: ({ zone }) => ({ preset: CHENNAI_ZONES.find(z => z.id === zone?.id)?.id }),
      merge: (value, state) => ({
        ...state,
        zone: CHENNAI_ZONES.find(z => z.id === (value as { preset?: string } | undefined)?.preset) ?? null,
      }),
    },
  ),
);

export function useSelectedZone() {
  return useDeliveryZone(s => s.zone) ?? CHENNAI_ZONES[2];
}

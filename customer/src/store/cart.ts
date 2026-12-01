"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OrderItem } from "@/lib/types";

interface CartState {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantLat: number | null;
  restaurantLng: number | null;
  prepMins: number;
  items: OrderItem[];
  setRestaurant: (info: {
    id: string;
    name: string;
    lat: number;
    lng: number;
    prepMins: number;
  }) => void;
  addItem: (item: Omit<OrderItem, "quantity">, qty?: number) => void;
  setQty: (menuItemId: string, quantity: number) => void;
  clear: () => void;
  itemCount: () => number;
  itemTotal: () => number;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      restaurantId: null,
      restaurantName: null,
      restaurantLat: null,
      restaurantLng: null,
      prepMins: 20,
      items: [],
      setRestaurant: (info) => {
        const current = get().restaurantId;
        if (current && current !== info.id) {
          set({
            restaurantId: info.id,
            restaurantName: info.name,
            restaurantLat: info.lat,
            restaurantLng: info.lng,
            prepMins: info.prepMins,
            items: [],
          });
        } else {
          set({
            restaurantId: info.id,
            restaurantName: info.name,
            restaurantLat: info.lat,
            restaurantLng: info.lng,
            prepMins: info.prepMins,
          });
        }
      },
      addItem: (item, qty = 1) => {
        const items = [...get().items];
        const idx = items.findIndex((i) => i.menu_item_id === item.menu_item_id);
        if (idx >= 0) {
          items[idx] = { ...items[idx], quantity: items[idx].quantity + qty };
        } else {
          items.push({ ...item, quantity: qty });
        }
        set({ items });
      },
      setQty: (menuItemId, quantity) => {
        if (quantity <= 0) {
          set({ items: get().items.filter((i) => i.menu_item_id !== menuItemId) });
          return;
        }
        set({
          items: get().items.map((i) =>
            i.menu_item_id === menuItemId ? { ...i, quantity } : i
          ),
        });
      },
      clear: () =>
        set({
          restaurantId: null,
          restaurantName: null,
          restaurantLat: null,
          restaurantLng: null,
          prepMins: 20,
          items: [],
        }),
      itemCount: () => get().items.reduce((s, i) => s + i.quantity, 0),
      itemTotal: () =>
        get().items.reduce((s, i) => s + i.offline_price * i.quantity, 0),
    }),
    { name: "localplate-cart" }
  )
);

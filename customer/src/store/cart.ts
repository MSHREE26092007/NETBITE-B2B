"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OrderItem } from "../lib/types";
import type { NetBiteMenuItem, NetBiteRestaurant } from "../lib/netbite-data";
import { BONDABITES_KITCHEN, SPEED_UP_MENU_ITEM_ID } from "../lib/snack-builder-data";

type CartItem = OrderItem & {
  // Only builder combinations have no standalone database menu row.
  configured?: NetBiteMenuItem;
};
type KitchenInfo = { id: string; name: string; lat: number; lng: number; prepMins: number };
interface CartState {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantLat: number | null;
  restaurantLng: number | null;
  prepMins: number;
  items: CartItem[];
  setRestaurant: (info: KitchenInfo) => void;
  addItem: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  addDish: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  addPlate: (restaurant: NetBiteRestaurant, items: NetBiteMenuItem[]) => void;
  setQty: (menuItemId: string, quantity: number) => void;
  clear: () => void;
  itemCount: () => number;
  itemTotal: () => number;
}

function maxQty(id: string) {
  return id === SPEED_UP_MENU_ITEM_ID ? 1 : 20;
}

function kitchen(info: KitchenInfo) {
  return {
    restaurantId: info.id, restaurantName: info.name,
    restaurantLat: info.lat, restaurantLng: info.lng, prepMins: info.prepMins,
  };
}

function mergeItem(items: CartItem[], item: Omit<CartItem, "quantity">, qty: number) {
  const i = items.findIndex(line => line.menu_item_id === item.menu_item_id);
  const quantity = Math.min(maxQty(item.menu_item_id), (items[i]?.quantity ?? 0) + qty);
  if (i < 0) items.push({ ...item, quantity });
  else items[i] = { ...item, quantity };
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
      setRestaurant: (info) => set(state => ({
        ...kitchen(info),
        items: state.restaurantId === info.id ? state.items : [],
      })),
      addItem: (item, qty = 1) => {
        const items = [...get().items];
        mergeItem(items, item, qty);
        set({ items });
      },
      addDish: (restaurant, item) => get().addPlate(restaurant, [item]),
      addPlate: (restaurant, dishes) => {
        const current = get();
        const items = current.restaurantId === restaurant.id ? [...current.items] : [];
        for (const dish of dishes) {
          mergeItem(items, {
            menu_item_id: dish.id, name: dish.name,
            offline_price: dish.offline_price, is_veg: dish.is_veg,
            configured: restaurant.id === BONDABITES_KITCHEN.id && !/^[a-f0-9]{8}-/i.test(dish.id) ? dish : undefined,
          }, 1);
        }
        set({ ...kitchen({ ...restaurant, prepMins: restaurant.prep_mins }), items });
      },
      setQty: (menuItemId, quantity) => {
        if (quantity <= 0) {
          set({ items: get().items.filter((i) => i.menu_item_id !== menuItemId) });
          return;
        }
        set({
          items: get().items.map((i) =>
            i.menu_item_id === menuItemId ? { ...i, quantity: Math.min(maxQty(menuItemId), quantity) } : i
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

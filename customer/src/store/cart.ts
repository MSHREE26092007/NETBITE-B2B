"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NetBiteMenuItem, NetBiteRestaurant } from "@/lib/netbite-data";
import {
  BONDABITES_LIVE_KITCHEN_UUID,
  isLiveKitchenRestaurantId,
  isSameCartRestaurant,
} from "@/lib/snack-builder-data";
import type { OrderItem } from "@/lib/types";

export interface CartRestaurantInfo {
  id: string;
  name: string;
  lat: number;
  lng: number;
  prepMins: number;
  category?: NetBiteRestaurant["category"];
  zone?: string;
  address?: string;
  cover_image?: string;
  tagline?: string;
}

export interface StorefrontCartLine {
  item: NetBiteMenuItem;
  restaurant: NetBiteRestaurant;
  quantity: number;
}

interface CartState {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantLat: number | null;
  restaurantLng: number | null;
  prepMins: number;
  restaurantMeta: NetBiteRestaurant | null;
  items: OrderItem[];
  setRestaurant: (info: CartRestaurantInfo) => void;
  addItem: (item: Omit<OrderItem, "quantity">, qty?: number) => void;
  addStorefrontItem: (
    restaurant: NetBiteRestaurant,
    item: NetBiteMenuItem,
    qty?: number
  ) => void;
  addConfiguredItems: (
    restaurant: NetBiteRestaurant,
    items: NetBiteMenuItem[]
  ) => void;
  setQty: (menuItemId: string, quantity: number) => void;
  clear: () => void;
  itemCount: () => number;
  itemTotal: () => number;
}

function buildFallbackRestaurant(state: CartState): NetBiteRestaurant {
  if (state.restaurantMeta && state.restaurantMeta.id === state.restaurantId) {
    return state.restaurantMeta;
  }
  return {
    id: state.restaurantId ?? "nb-bondabites-kitchen",
    name: state.restaurantName ?? "NetBite Live Kitchen · All-Day Leaf",
    category: "South Indian Tiffin",
    cuisines: ["Chennai Counter Menu"],
    zone: "OMR",
    address: "Chennai Counter Kitchen",
    lat: state.restaurantLat ?? 12.9369,
    lng: state.restaurantLng ?? 80.2367,
    prep_mins: state.prepMins ?? 0,
    rating: 4.9,
    verified_menu: true,
    is_veg_only: state.items.every((it) => it.is_veg),
    cover_image: "/bondabites/fried-bonda.png",
    tagline: "Exact offline counter menu rates · 0% commission.",
    commission_rate: 0,
    items: [],
  };
}

export function selectStorefrontCartLines(
  state: Pick<
    CartState,
    | "restaurantId"
    | "restaurantName"
    | "restaurantLat"
    | "restaurantLng"
    | "prepMins"
    | "restaurantMeta"
    | "items"
  >
): StorefrontCartLine[] {
  if (!state.restaurantId || state.items.length === 0) return [];
  const rest = buildFallbackRestaurant(state as CartState);
  return state.items.map((it) => ({
    restaurant: rest,
    quantity: it.quantity,
    item: {
      id: it.menu_item_id,
      restaurant_id: rest.id,
      name: it.name,
      description: it.description ?? "Exact offline counter price",
      offline_price: Number(it.offline_price),
      other_app_price:
        typeof it.other_app_price === "number"
          ? it.other_app_price
          : Math.round(Number(it.offline_price) * 1.32),
      is_veg: Boolean(it.is_veg),
      image_url: it.image_url ?? rest.cover_image,
    },
  }));
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      restaurantId: null,
      restaurantName: null,
      restaurantLat: null,
      restaurantLng: null,
      prepMins: 0,
      restaurantMeta: null,
      items: [],
      setRestaurant: (info) => {
        const current = get().restaurantId;
        const prevMeta = get().restaurantMeta;
        const sameKitchen = isSameCartRestaurant(current, info.id);
        const resolvedId = isLiveKitchenRestaurantId(info.id)
          ? BONDABITES_LIVE_KITCHEN_UUID
          : info.id;
        const nextMeta: NetBiteRestaurant =
          prevMeta && isSameCartRestaurant(prevMeta.id, info.id)
            ? {
                ...prevMeta,
                id: resolvedId,
                name: info.name,
                lat: info.lat,
                lng: info.lng,
                prep_mins: info.prepMins,
              }
            : {
                id: resolvedId,
                name: info.name,
                category: info.category ?? "South Indian Tiffin",
                cuisines: [info.zone ?? "Chennai"],
                zone: info.zone ?? "OMR",
                address: info.address ?? "Chennai Counter Kitchen",
                lat: info.lat,
                lng: info.lng,
                prep_mins: info.prepMins,
                rating: 4.9,
                verified_menu: true,
                is_veg_only: false,
                cover_image: info.cover_image ?? "/images/food/biryani.jpg",
                tagline:
                  info.tagline ?? "Exact offline counter menu price · 0% cut.",
                commission_rate: 0,
                items: [],
              };

        if (current && !sameKitchen) {
          set({
            restaurantId: resolvedId,
            restaurantName: info.name,
            restaurantLat: info.lat,
            restaurantLng: info.lng,
            prepMins: info.prepMins,
            restaurantMeta: nextMeta,
            items: [],
          });
        } else {
          set({
            restaurantId: resolvedId,
            restaurantName: info.name,
            restaurantLat: info.lat,
            restaurantLng: info.lng,
            prepMins: info.prepMins,
            restaurantMeta: nextMeta,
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
      addStorefrontItem: (restaurant, item, qty = 1) => {
        const state = get();
        const switching =
          Boolean(state.restaurantId) &&
          !isSameCartRestaurant(state.restaurantId, restaurant.id);
        const resolvedId = isLiveKitchenRestaurantId(restaurant.id)
          ? BONDABITES_LIVE_KITCHEN_UUID
          : restaurant.id;
        const normalizedRest =
          resolvedId === restaurant.id
            ? restaurant
            : { ...restaurant, id: resolvedId };
        const baseItems = switching ? [] : [...state.items];
        const idx = baseItems.findIndex((i) => i.menu_item_id === item.id);
        if (idx >= 0) {
          baseItems[idx] = {
            ...baseItems[idx],
            quantity: baseItems[idx].quantity + qty,
          };
        } else {
          baseItems.push({
            menu_item_id: item.id,
            name: item.name,
            offline_price: item.offline_price,
            other_app_price: item.other_app_price,
            image_url: item.image_url,
            description: item.description,
            is_veg: item.is_veg,
            quantity: qty,
          });
        }
        set({
          restaurantId: resolvedId,
          restaurantName: normalizedRest.name,
          restaurantLat: normalizedRest.lat,
          restaurantLng: normalizedRest.lng,
          prepMins: normalizedRest.prep_mins,
          restaurantMeta: normalizedRest,
          items: baseItems,
        });
      },
      addConfiguredItems: (restaurant, newItems) => {
        const state = get();
        const switching =
          Boolean(state.restaurantId) &&
          !isSameCartRestaurant(state.restaurantId, restaurant.id);
        const resolvedId = isLiveKitchenRestaurantId(restaurant.id)
          ? BONDABITES_LIVE_KITCHEN_UUID
          : restaurant.id;
        const normalizedRest =
          resolvedId === restaurant.id
            ? restaurant
            : { ...restaurant, id: resolvedId };
        const next = switching ? [] : [...state.items];
        for (const item of newItems) {
          const idx = next.findIndex((l) => l.menu_item_id === item.id);
          if (idx >= 0) {
            next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
          } else {
            next.push({
              menu_item_id: item.id,
              name: item.name,
              offline_price: item.offline_price,
              other_app_price: item.other_app_price,
              image_url: item.image_url,
              description: item.description,
              is_veg: item.is_veg,
              quantity: 1,
            });
          }
        }
        set({
          restaurantId: resolvedId,
          restaurantName: normalizedRest.name,
          restaurantLat: normalizedRest.lat,
          restaurantLng: normalizedRest.lng,
          prepMins: normalizedRest.prep_mins,
          restaurantMeta: normalizedRest,
          items: next,
        });
      },
      setQty: (menuItemId, quantity) => {
        if (quantity <= 0) {
          const remaining = get().items.filter(
            (i) => i.menu_item_id !== menuItemId
          );
          if (remaining.length === 0) {
            set({
              restaurantId: null,
              restaurantName: null,
              restaurantLat: null,
              restaurantLng: null,
              prepMins: 0,
              restaurantMeta: null,
              items: [],
            });
            return;
          }
          set({ items: remaining });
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
          prepMins: 0,
          restaurantMeta: null,
          items: [],
        }),
      itemCount: () => get().items.reduce((s, i) => s + i.quantity, 0),
      itemTotal: () =>
        get().items.reduce((s, i) => s + i.offline_price * i.quantity, 0),
    }),
    { name: "localplate-cart" }
  )
);

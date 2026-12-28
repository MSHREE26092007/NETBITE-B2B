"use client";

import { useMemo } from "react";
import { useCart } from "./cart";
import { BONDABITES_KITCHEN } from "../lib/snack-builder-data";
import type { NetBiteRestaurant } from "../lib/netbite-data";

export function resolveCart(
  cart: ReturnType<typeof useCart.getState>,
  restaurants: NetBiteRestaurant[],
  loading: boolean,
) {
  const live = restaurants.find(r => r.id === cart.restaurantId);
  // Retain unavailable lines for removal. Never silently omit part of an order.
  const restaurant = live ?? {
    ...BONDABITES_KITCHEN,
    id: cart.restaurantId ?? "", name: cart.restaurantName ?? "",
    lat: cart.restaurantLat ?? 0, lng: cart.restaurantLng ?? 0, items: [],
  };
  let checkoutIssue = loading ? "Checking the latest menu…"
    : !live ? "This kitchen is unavailable. Choose another kitchen or try again later." : "";
  let hasMain = false;
  const cartLines = cart.items.map(entry => {
    const id = entry.menu_item_id;
    const dish = live?.items.find(m => m.id === id);
    const custom = restaurant.id === BONDABITES_KITCHEN.id && entry.configured?.id === id
      ? entry.configured : undefined;
    if (dish || (custom && /-(veg|nv)-[SML]-/.test(id))) hasMain = true;
    if (!dish && !custom && !checkoutIssue) checkoutIssue = `Remove the unavailable item “${entry.name}” to continue.`;
    const item = dish ?? custom ?? {
      id, restaurant_id: restaurant.id, name: entry.name, is_veg: entry.is_veg,
      description: "", image_url: "", offline_price: entry.offline_price,
      other_app_price: entry.offline_price,
    };
    return { item, restaurant, quantity: entry.quantity };
  });
  if (cartLines.length && !hasMain && !checkoutIssue) checkoutIssue = "Add a main dish to order sides or priority.";
  return { cartLines, checkoutIssue };
}

export function useStorefrontCart(restaurants: NetBiteRestaurant[], loading: boolean) {
  const cart = useCart();
  const resolved = useMemo(() => resolveCart(cart, restaurants, loading), [cart, restaurants, loading]);
  return { ...resolved, handleAddItem: cart.addDish, handleAddConfiguredSnack: cart.addPlate,
    handleSetQty: cart.setQty, clearCart: cart.clear, cartCount: cart.items.reduce((sum, i) => sum + i.quantity, 0) };
}

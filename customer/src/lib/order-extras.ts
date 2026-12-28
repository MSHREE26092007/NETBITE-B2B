import { ALL_MENU_SIDES, BONDABITES_KITCHEN, SPEED_UP_MENU_ITEM } from "./snack-builder-data";
import type { OrderItem } from "./types";

// Only allow catalog sides and one priority request before the kitchen accepts.
export function priceExtra(restaurantId: string, items: OrderItem[], id: string) {
  if (restaurantId !== BONDABITES_KITCHEN.id) return null;
  const priority = id === SPEED_UP_MENU_ITEM.id;
  const side = ALL_MENU_SIDES.find((entry) => entry.id === id);
  if (!priority && !side) return null;
  const item = side
    ? { menu_item_id: id, name: side.name, offline_price: side.price, is_veg: side.isVeg }
    : { menu_item_id: id, name: SPEED_UP_MENU_ITEM.name, offline_price: SPEED_UP_MENU_ITEM.offline_price, is_veg: true };
  const existing = items.find((entry) => entry.menu_item_id === id);
  if (existing && (priority || existing.quantity >= 20 || existing.offline_price !== item.offline_price)) return null;
  if (!existing && items.length >= 50) return null;
  return {
    price: item.offline_price,
    items: existing
      ? items.map((entry) => entry === existing ? { ...entry, quantity: entry.quantity + 1 } : entry)
      : [...items, { ...item, quantity: 1 }],
  };
}

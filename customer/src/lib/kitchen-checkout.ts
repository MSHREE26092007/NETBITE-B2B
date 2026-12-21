import {
  ALL_MENU_SIDES,
  BONDABITES_KITCHEN,
  MEAL_COURSES,
  SPEED_UP_MENU_ITEM,
} from "./snack-builder-data";
import { CHENNAI_ZONES } from "./netbite-data";

export function kitchenLocation(r: {
  id: string;
  area?: string;
  lat?: number;
  lng?: number;
}) {
  if (r.id === BONDABITES_KITCHEN.id) return BONDABITES_KITCHEN;
  if (r.lat && r.lng && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180)
    return { lat: r.lat, lng: r.lng };
  return (
    CHENNAI_ZONES.find(
      (z) => z.label.toLowerCase() === r.area?.toLowerCase(),
    ) ?? CHENNAI_ZONES[2]
  );
}

type Dish = {
  name: string;
  offline_price: number;
  is_veg: boolean;
  main: boolean;
};
const menu = new Map<string, Dish>();
// Build a trusted price list for the exact combinations the builder can emit.
for (const course of Object.values(MEAL_COURSES)) {
  for (const addon of course.addons) {
    menu.set(`${course.id}-addon-${addon.id}`, {
      name: addon.fullName,
      offline_price: addon.price,
      is_veg: addon.isVeg,
      main: false,
    });
  }
  const combinations = course.ingredients.reduce<(typeof course.ingredients)[]>(
    (sets, ingredient) => [...sets, ...sets.map((set) => [...set, ingredient])],
    [[]],
  );
  for (const ingredients of combinations) {
    const key =
      ingredients
        .map((i) => i.id)
        .sort()
        .join("-") || "base";
    const extra = ingredients.reduce((sum, i) => sum + i.price, 0);
    const label = ingredients.length
      ? " · " + ingredients.map((i) => i.name).join(", ")
      : "";
    for (const variant of [course, course.nonVegVariant]) {
      const veg = variant === course;
      for (const size of Object.values(variant.sizes)) {
        menu.set(`${course.id}-${veg ? "veg" : "nv"}-${size.id}-${key}`, {
          name: variant.dishLabel + " · " + size.label + label,
          offline_price: size.basePrice + extra,
          is_veg: veg && ingredients.every((i) => i.isVeg),
          main: true,
        });
      }
    }
  }
}
for (const side of ALL_MENU_SIDES)
  menu.set(side.id, {
    name: side.name,
    offline_price: side.price,
    is_veg: side.isVeg,
    main: false,
  });
menu.set(SPEED_UP_MENU_ITEM.id, { ...SPEED_UP_MENU_ITEM, main: false });
export function configuredDish(restaurantId: string, id: string) {
  return restaurantId === BONDABITES_KITCHEN.id ? menu.get(id) : undefined;
}

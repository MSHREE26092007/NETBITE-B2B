import { calcCourierFee, calcZoneDistanceKm, NETBITE_FLAT_PLATFORM_FEE, type ChennaiZone, type NetBiteRestaurant } from "./netbite-data";

export const QUICK_PROMPTS = [
  "Vegetarian dishes under ₹150 near me",
  "Lunch dishes under ₹250",
  "How much could I save on a ₹300 food bill?",
];

export interface Recommendation {
  restaurantId: string;
  restaurantName: string;
  itemId: string;
  itemName: string;
  offlinePrice: number;
  reason: string;
}

// Use exact catalog data for simple requests. Leave open-ended questions to Gemini.
export function quickMeal(query: string, restaurants: NetBiteRestaurant[], zone: ChennaiZone) {
  const text = query.trim().toLowerCase().replace(/[?.!]$/, "");
  if (/^(?:what(?: is|’s|'s| are)|how much (?:is|are|do you charge for)) (?:the |your |netbite['’]s )?(?:flat )?(?:platform|delivery|courier|service) (?:fees?|charges?|costs?)(?: (?:for|per|on) (?:one |an? )?order)?$/.test(text)) {
    return {
      reply: `The platform fee is ₹${NETBITE_FLAT_PLATFORM_FEE} per order. Delivery starts at ₹${calcCourierFee(0)} for up to 2 km and varies by distance. Your cart shows the full bill before you confirm.`,
      recommendations: [] as Recommendation[],
    };
  }
  const estimate = text.match(/^how much (?:could|do) i save(?: vs swiggy)? on a ₹(\d{1,6}) (?:food bill|order)$/);
  if (estimate) {
    const food = Number(estimate[1]);
    const net = food + NETBITE_FLAT_PLATFORM_FEE;
    const other = Math.round(food * 1.3) + 45;
    return {
      reply: `NetBite comes to ₹${net} before delivery. The calculator estimates ₹${other} for an app with 30% markup and ₹45 in fees. That puts estimated savings at ₹${other - net}. Actual offers and delivery fees vary.`,
      recommendations: [] as Recommendation[],
    };
  }
  const filter = text.match(/^(?:best |show me |show )?(?:(pure veg|veg|vegetarian|non[- ]?veg(?:etarian)?) )?(?:(breakfast|lunch|dinner|snacks|biryani|bonda|dosa|parotta) ?)?(?:dishes|meals|food|options)?(?: ?(under|below|up to) (?:₹|rs\.? ?)?(\d{1,5}))?(?: near me)?$/);
  if (!filter || !(filter[1] || filter[2] || filter[4])) return null;
  const [, diet, course, bound, max] = filter;
  const matches = restaurants.flatMap(r => {
    const distance = calcZoneDistanceKm(zone.lat, zone.lng, r.lat, r.lng);
    return r.items.filter(item => {
      if (diet && item.is_veg !== !diet.startsWith("non")) return false;
      if (max && (bound === "up to" ? item.offline_price > Number(max) : item.offline_price >= Number(max))) return false;
      if (course && ![item.name, item.description.split(" · ")[0]].join(" ").toLowerCase().includes(course)) return false;
      return true;
    }).map(item => ({
      distance,
      restaurantId: r.id, restaurantName: r.name, itemId: item.id,
      itemName: item.name, offlinePrice: item.offline_price,
      reason: `${item.is_veg ? "Veg" : "Non-veg"} · ${distance} km${item.is_veg && !r.is_veg_only ? " · Mixed kitchen" : ""}`,
    }));
  }).sort((a, b) => a.distance - b.distance || a.offlinePrice - b.offlinePrice);
  return {
    reply: matches.length
      ? "From the live menu, sorted by distance and dish price. Platform and delivery fees are extra."
      : "No available dishes match that filter. Try a different dish or budget.",
    recommendations: matches.slice(0, 6),
  };
}

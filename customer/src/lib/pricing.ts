import { distanceKm } from "./geo";
import type { AggregatorEstimate, BillBreakdown, OrderItem } from "./types";

// ── NetBite fees ─────────────────────────────────────────────────────────────
export const GST_RATE = 0.05;
export const PLATFORM_FEE = 15;
export const SWIGGY_MARKUP = 0.3;
export const ZOMATO_MARKUP = 0.25;
/** Legacy: average markup used as reference */
export const AGGREGATOR_MARKUP = SWIGGY_MARKUP;

export const DELIVERY_BASE_FEE = 25;
export const DELIVERY_BASE_KM = 2;
export const DELIVERY_PER_KM = 7;

export function estimateCourierRates(km: number): {
  porter: number;
  rapido: number;
  shiprocket: number;
} {
  const safeKm = Math.max(0, km);
  const porter =
    safeKm <= 2 ? 30 : Math.round(30 + Math.ceil(safeKm - 2) * 8);
  const rapido =
    safeKm <= 2 ? 25 : Math.round(25 + Math.ceil(safeKm - 2) * 7);
  const shiprocket =
    safeKm <= 3 ? 35 : Math.round(35 + Math.ceil(safeKm - 3) * 10);
  return { porter, rapido, shiprocket };
}

/**
 * Best estimated delivery fee across hyperlocal bike-delivery rate schedules.
 */
export function calcDeliveryFee(distance: number): number {
  const rates = estimateCourierRates(distance);
  return Math.min(rates.porter, rates.rapido, rates.shiprocket);
}

export function calcEtaMins(distance: number, prepMins = 20): number {
  const rideMins = Math.max(8, Math.round(distance * 4));
  return prepMins + rideMins;
}

export function calcItemTotal(items: OrderItem[]): number {
  return items.reduce((sum, i) => sum + i.offline_price * i.quantity, 0);
}

export function estimateDishPrices(offlinePrice: number): {
  swiggy: number;
  zomato: number;
  minSavings: number;
  maxSavings: number;
} {
  const swiggy = Math.round(offlinePrice * (1 + SWIGGY_MARKUP));
  const zomato = Math.round(offlinePrice * (1 + ZOMATO_MARKUP));
  return {
    swiggy,
    zomato,
    minSavings: Math.max(0, zomato - offlinePrice),
    maxSavings: Math.max(0, swiggy - offlinePrice),
  };
}

// ── Aggregator delivery fee schedules (public knowledge, approximate) ─────────

function swiggyDeliveryFee(km: number): number {
  if (km <= 1) return 39;
  if (km <= 2) return 49;
  if (km <= 4) return 59;
  if (km <= 6) return 69;
  return Math.round(79 + Math.ceil(km - 6) * 12);
}

function zomatoDeliveryFee(km: number): number {
  if (km <= 1) return 25;
  if (km <= 2) return 35;
  if (km <= 4) return 50;
  if (km <= 6) return 59;
  return Math.round(69 + Math.ceil(km - 6) * 10);
}

/**
 * Computes estimated Swiggy & Zomato totals for the same order.
 * Based on known typical aggregator pricing structure:
 *  - Swiggy:  food +30% above dine-in + delivery slab + ₹4/item packaging + ₹5 platform
 *  - Zomato:  food +25% above dine-in + delivery slab + ₹3/item packaging + ₹5 platform
 */
export function calcAggregatorComparisons(params: {
  items: OrderItem[];
  distanceKm: number;
}): { swiggy: AggregatorEstimate; zomato: AggregatorEstimate } {
  const dineIn = params.items.reduce(
    (s, i) => s + i.offline_price * i.quantity,
    0
  );
  const qty = params.items.reduce((s, i) => s + i.quantity, 0);

  const sFood = Math.round(dineIn * (1 + SWIGGY_MARKUP));
  const sDel = swiggyDeliveryFee(params.distanceKm);
  const sPack = qty * 4;
  const sPlat = 5;
  const sGst = Math.round(sFood * GST_RATE);
  const sTotal = sFood + sDel + sPack + sGst + sPlat;

  const zFood = Math.round(dineIn * (1 + ZOMATO_MARKUP));
  const zDel = zomatoDeliveryFee(params.distanceKm);
  const zPack = qty * 3;
  const zPlat = 5;
  const zGst = Math.round(zFood * GST_RATE);
  const zTotal = zFood + zDel + zPack + zGst + zPlat;

  return {
    swiggy: {
      name: "Swiggy",
      itemTotal: sFood,
      deliveryFee: sDel,
      packagingFee: sPack,
      platformFee: sPlat,
      gst: sGst,
      total: sTotal,
    },
    zomato: {
      name: "Zomato",
      itemTotal: zFood,
      deliveryFee: zDel,
      packagingFee: zPack,
      platformFee: zPlat,
      gst: zGst,
      total: zTotal,
    },
  };
}

export function buildBill(params: {
  items: OrderItem[];
  restaurantLat: number;
  restaurantLng: number;
  customerLat: number;
  customerLng: number;
  prepMins?: number;
  platformFee?: number;
  deliveryFeeOverride?: number;
  distanceKmOverride?: number;
  etaMinsOverride?: number;
}): BillBreakdown {
  const itemTotal = calcItemTotal(params.items);
  const gstAmount = Math.round(itemTotal * GST_RATE * 100) / 100;
  const distance =
    params.distanceKmOverride ??
    distanceKm(
      params.restaurantLat,
      params.restaurantLng,
      params.customerLat,
      params.customerLng
    );
  const deliveryFee = params.deliveryFeeOverride ?? calcDeliveryFee(distance);
  const platformFee = params.platformFee ?? PLATFORM_FEE;
  const grandTotal =
    Math.round((itemTotal + gstAmount + deliveryFee + platformFee) * 100) /
    100;

  const comparisons = calcAggregatorComparisons({
    items: params.items,
    distanceKm: distance,
  });

  const bestAggregator = Math.min(
    comparisons.swiggy.total,
    comparisons.zomato.total
  );
  const estimatedSavings = Math.max(
    0,
    Math.round((bestAggregator - grandTotal) * 100) / 100
  );

  return {
    itemTotal,
    gstAmount,
    deliveryFee,
    platformFee,
    grandTotal,
    estimatedSavings,
    aggregatorCompareTotal: bestAggregator,
    distanceKm: Math.round(distance * 100) / 100,
    etaMins: params.etaMinsOverride ?? calcEtaMins(distance, params.prepMins),
    comparisons,
  };
}

/** Per-dish savings shown next to price in menu */
export function savingsVsAggregator(offlinePrice: number): number {
  return Math.round(offlinePrice * AGGREGATOR_MARKUP);
}

"use client";

import { formatInvoiceNumber } from "@/lib/invoice";
import {
  calcCourierFee,
  getCoolingWindowRemainingSecs,
  NETBITE_FLAT_PLATFORM_FEE,
  type ChennaiZone,
  type NetBiteMenuItem,
  type NetBiteOrder,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import { extractIndianTenDigits } from "@/lib/phone";
import {
  ALL_MENU_SIDES,
  appendWaitItemToOrder,
  BONDABITES_KITCHEN,
  cancelNetBiteOrder,
  MEAL_COURSE_ORDER,
  MEAL_COURSES,
  sideOptionToMenuItem,
  SPEED_UP_MENU_ITEM,
  type DietPreference,
  type MealCategoryId,
  type SnackSizeId,
} from "@/lib/snack-builder-data";
import {
  getLocalSupportTickets,
  saveSupportTicketLocally,
} from "@/lib/support-tickets";
import type { SupportTicketRecord } from "@/lib/support-ticket-types";
import {
  fetchCustomerOrderHistory,
  saveOrderToCustomerHistory,
} from "@/lib/supabase";
import { selectStorefrontCartLines, useCart } from "@/store/cart";
import { useLocationStore } from "@/store/location";
import {
  buildPlateSummarySnapshot,
  getActivePlateSummary,
  getAllNonEmptyPlateSummaries,
  usePlateStore,
} from "@/store/plate";

export interface VoiceOrderCardData {
  id: string;
  shortCode: string;
  invoiceNumber: string;
  restaurantName: string;
  statusLabel: string;
  paymentLabel: string;
  isPaid: boolean;
  prepLabel: string;
  itemsSummary: string;
  grandTotal: number;
  savings: number;
}

export interface VoiceMenuCardData {
  restaurantId: string;
  restaurantName: string;
  itemId: string;
  itemName: string;
  offlinePrice: number;
  otherAppPrice: number;
  isVeg: boolean;
  zone: string;
}

export interface VoicePlateCardData {
  mealId: string;
  mealLabel: string;
  baseDishLabel: string;
  size: string;
  sizeLabel: string;
  isVegPlate: boolean;
  addons: Array<{ id: string; name: string; price: number }>;
  isCooked: boolean;
  addedToBag: boolean;
  totalWithAddons: number;
  otherAppsEstimate: number;
}

export type VoiceActionCard =
  | { kind: "order"; order: VoiceOrderCardData }
  | { kind: "menu"; items: VoiceMenuCardData[] }
  | { kind: "plate"; plate: VoicePlateCardData }
  | { kind: "ticket"; ticket: SupportTicketRecord };

export interface VoiceToolContext {
  restaurants: NetBiteRestaurant[];
  selectedZone: ChennaiZone;
  activeOrder?: NetBiteOrder | null;
  recentTranscript: string;
  onAddItem?: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  onApplySearch?: (query: string) => void;
  onOpenCart?: () => void;
  onUpdateActiveOrder?: (next: NetBiteOrder) => void;
  onEmitCard: (card: VoiceActionCard) => void;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  new: "Sent to Kitchen",
  accepted: "Kitchen Accepted",
  preparing: "Preparing Fresh",
  ready: "Ready / Cooling Window",
  picked_up: "Courier En Route",
  delivered: "Delivered",
  cancelled: "Cancelled",
  ORDER_CONFIRMED: "Sent to Kitchen",
  KITCHEN_PREPARING: "Preparing Fresh",
  COURIER_EN_ROUTE: "Courier En Route",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

const STOP_WORDS = new Set([
  "best",
  "good",
  "food",
  "dish",
  "dishes",
  "item",
  "items",
  "under",
  "below",
  "rs",
  "rupees",
  "inr",
  "near",
  "me",
  "menu",
  "price",
  "prices",
  "show",
  "find",
  "give",
  "want",
  "please",
  "with",
  "for",
  "in",
  "at",
  "and",
  "or",
]);

function mapStatusText(raw?: string): string {
  if (!raw) return "Sent to Kitchen";
  return ORDER_STATUS_LABELS[raw] ?? raw;
}

function normalizeIdToken(s: string): string {
  return s.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function formatPaymentLabel(
  paymentMethod?: string | null,
  paymentStatus?: string | null
): { paymentLabel: string; isPaid: boolean } {
  const isPaid = paymentStatus === "paid";
  if (isPaid) {
    return {
      paymentLabel:
        paymentMethod === "cod"
          ? "Paid (COD Collected)"
          : paymentMethod === "razorpay"
            ? "Paid Online (Razorpay)"
            : "Paid",
      isPaid: true,
    };
  }
  if (paymentMethod === "cod") {
    return { paymentLabel: "Pending — Cash on Delivery", isPaid: false };
  }
  if (paymentMethod === "razorpay") {
    return { paymentLabel: "Payment Pending", isPaid: false };
  }
  return { paymentLabel: "Pending — UPI QR on Delivery", isPaid: false };
}

function formatPrepLabel(
  prepMode?: "instant" | "standard",
  prepMins?: number
): string {
  if (prepMode === "instant" || prepMins === 0) {
    return "Instant Ready (0 min prep · cooling window active)";
  }
  const mins = typeof prepMins === "number" && prepMins > 0 ? prepMins : 5;
  return `Fresh Batch (~${mins} mins prep)`;
}

function toPlateCardData(
  snap: ReturnType<typeof getActivePlateSummary>
): VoicePlateCardData {
  return {
    mealId: snap.mealId,
    mealLabel: snap.mealLabel,
    baseDishLabel: snap.baseDishLabel,
    size: snap.size,
    sizeLabel: snap.sizeLabel,
    isVegPlate: snap.isVegPlate,
    addons: snap.addons.map((a) => ({
      id: a.id,
      name: a.name,
      price: a.price,
    })),
    isCooked: snap.isCooked,
    addedToBag: snap.addedFeedback,
    totalWithAddons: snap.totalWithAddons,
    otherAppsEstimate: snap.otherAppsEstimate,
  };
}

function parseMealCategory(raw?: unknown): MealCategoryId | null {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s.includes("breakfast") || s.includes("tiffin") || s.includes("idli") || s.includes("dosa")) {
    return "breakfast";
  }
  if (s.includes("lunch") || s.includes("biryani") || s.includes("dum")) {
    return "lunch";
  }
  if (s.includes("dinner") || s.includes("parotta") || s.includes("chapathi") || s.includes("night")) {
    return "dinner";
  }
  if (s.includes("meal") || s.includes("rice") || s.includes("saapadu")) {
    return "meals";
  }
  if (s.includes("snack") || s.includes("bonda") || s.includes("evening")) {
    return "snacks";
  }
  return null;
}

function parsePlateSize(raw?: unknown): SnackSizeId | null {
  const s = String(raw ?? "").trim().toUpperCase();
  if (s === "S" || s.includes("SMALL") || s.includes("MINI") || s.includes("QUARTER")) {
    return "S";
  }
  if (s === "M" || s.includes("MEDIUM") || s.includes("REGULAR") || s.includes("STANDARD") || s.includes("FULL")) {
    return "M";
  }
  if (s === "L" || s.includes("LARGE") || s.includes("JUMBO") || s.includes("FEAST") || s.includes("ROYAL")) {
    return "L";
  }
  return null;
}

function buildPlateCatalogRestaurant(): NetBiteRestaurant {
  const virtualItems: NetBiteMenuItem[] = [...BONDABITES_KITCHEN.items];
  for (const mealId of MEAL_COURSE_ORDER) {
    const c = MEAL_COURSES[mealId];
    for (const sizeKey of ["S", "M", "L"] as const) {
      const vegSz = c.sizes[sizeKey];
      virtualItems.push({
        id: `${c.id}-veg-${sizeKey}-base`,
        restaurant_id: BONDABITES_KITCHEN.id,
        name: `${c.dishLabel} (${c.tabLabel} · ${vegSz.label})`,
        description: c.subtitle,
        offline_price: vegSz.basePrice,
        other_app_price: vegSz.otherAppPrice,
        is_veg: true,
        image_url: c.cookedImg,
      });
      const nvSz = c.nonVegVariant.sizes[sizeKey];
      virtualItems.push({
        id: `${c.id}-nv-${sizeKey}-base`,
        restaurant_id: BONDABITES_KITCHEN.id,
        name: `${c.nonVegVariant.dishLabel} (${c.tabLabel} · ${nvSz.label})`,
        description: c.subtitle,
        offline_price: nvSz.basePrice,
        other_app_price: nvSz.otherAppPrice,
        is_veg: false,
        image_url: c.nonVegVariant.cookedImg,
      });
    }
    for (const ad of c.addons) {
      if (ad.price <= 0) continue;
      virtualItems.push({
        id: `${c.id}-addon-${ad.id}`,
        restaurant_id: BONDABITES_KITCHEN.id,
        name: ad.fullName,
        description: `${c.tabLabel} banana leaf add-on`,
        offline_price: ad.price,
        other_app_price: ad.otherAppPrice,
        is_veg: ad.isVeg,
        image_url: ad.img,
      });
    }
  }
  return {
    ...BONDABITES_KITCHEN,
    items: virtualItems,
  };
}

async function resolveCatalog(
  current: NetBiteRestaurant[]
): Promise<NetBiteRestaurant[]> {
  let list = [...current];
  if (list.length === 0) {
    try {
      const res = await fetch("/api/voice/catalog", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { restaurants?: NetBiteRestaurant[] };
        if (Array.isArray(data.restaurants)) {
          list = [...data.restaurants];
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  // Always make banana-leaf plate courses & cooling/counter sides searchable
  const hasBuilder = list.some((r) => r.id === BONDABITES_KITCHEN.id);
  if (!hasBuilder) {
    list.push(buildPlateCatalogRestaurant());
  }
  return list;
}

export async function executeVoiceTool(
  name: string,
  args: Record<string, unknown>,
  ctx: VoiceToolContext
): Promise<Record<string, unknown>> {
  switch (name) {
    case "get_plate_and_cart": {
      const plateState = usePlateStore.getState();
      const activePlate = buildPlateSummarySnapshot({
        mealId: plateState.activeMeal,
        dietMode: plateState.dietMode,
        draft: plateState.drafts[plateState.activeMeal],
      });
      const includeAllTabs = Boolean(args.includeAllTabs);
      const otherNonEmpty = includeAllTabs
        ? getAllNonEmptyPlateSummaries()
            .filter((p) => p.mealId !== activePlate.mealId && p.hasAnySelection)
            .map((p) => ({
              mealTab: p.mealLabel,
              baseDish: p.baseDishLabel,
              size: p.sizeLabel,
              addedDishesOnLeaf: p.addons.map((a) => a.name),
              totalInr: p.totalWithAddons,
              isCooked: p.isCooked,
            }))
        : [];

      const cartState = useCart.getState();
      const cartLines = selectStorefrontCartLines(cartState);
      const cartFoodTotal = cartLines.reduce(
        (s, l) => s + l.item.offline_price * l.quantity,
        0
      );
      const locState = useLocationStore.getState().location;

      ctx.onEmitCard({ kind: "plate", plate: toPlateCardData(activePlate) });

      return {
        plateStatus: activePlate.addons.length > 0 || activePlate.isCooked
          ? "has_items"
          : "base_dish_ready",
        activePlate: {
          mealTab: activePlate.mealLabel,
          mealId: activePlate.mealId,
          dietMode: activePlate.dietMode,
          baseDish: activePlate.baseDishLabel,
          size: `${activePlate.size} (${activePlate.sizeLabel})`,
          basePriceInr: activePlate.basePrice,
          isPureVegPlate: activePlate.isVegPlate,
          addedDishesOnLeaf: activePlate.addons.map((a) => ({
            name: a.fullName,
            priceInr: a.price,
            isVeg: a.isVeg,
          })),
          isCookedOrPrepared: activePlate.isCooked,
          alreadyAddedToCart: activePlate.addedFeedback,
          plateTotalInr: activePlate.totalWithAddons,
          otherAppsEstimateInr: activePlate.otherAppsEstimate,
        },
        otherNonEmptyPlates: otherNonEmpty,
        bagCart: {
          itemCount: cartLines.reduce((s, l) => s + l.quantity, 0),
          restaurantName: cartState.restaurantName ?? null,
          items: cartLines.map((l) => ({
            name: l.item.name,
            quantity: l.quantity,
            unitPriceInr: l.item.offline_price,
            lineTotalInr: l.item.offline_price * l.quantity,
          })),
          foodTotalInr: cartFoodTotal,
          platformFeeInr: cartLines.length > 0 ? NETBITE_FLAT_PLATFORM_FEE : 0,
        },
        deliveryLocation: {
          zoneLabel: ctx.selectedZone.label || locState.label,
          landmark: ctx.selectedZone.landmark,
          detectionMethod:
            ctx.selectedZone.detectionMethod ?? locState.detectionMethod ?? "preset",
        },
      };
    }

    case "customize_plate": {
      const store = usePlateStore.getState();
      const action = String(args.action ?? "inspect").trim().toLowerCase();
      const parsedMeal = parseMealCategory(args.meal);
      if (parsedMeal && parsedMeal !== store.activeMeal) {
        store.setActiveMeal(parsedMeal);
      }
      const targetMeal = parsedMeal ?? usePlateStore.getState().activeMeal;
      const course = MEAL_COURSES[targetMeal];
      const itemQuery = String(args.itemName ?? "").trim().toLowerCase();
      let note = "";

      switch (action) {
        case "switch_meal": {
          if (!parsedMeal) {
            return {
              updated: false,
              message:
                "Specify which meal tab: Breakfast, Meals, Lunch, Dinner, or Snacks.",
            };
          }
          note = `Switched plate to ${course.tabLabel}`;
          break;
        }
        case "set_diet": {
          const dRaw = String(args.diet ?? "").trim().toLowerCase();
          const diet: DietPreference =
            dRaw === "veg" || dRaw === "pure_veg"
              ? "veg"
              : dRaw === "nonveg" || dRaw === "non-veg"
                ? "nonveg"
                : "all";
          store.setDietMode(diet);
          note = `Diet filter set to ${diet}`;
          break;
        }
        case "set_veg_base": {
          store.setBaseStyle(false, targetMeal);
          note = `Switched base dish to ${course.dishLabel}`;
          break;
        }
        case "set_nonveg_base": {
          store.setBaseStyle(true, targetMeal);
          note = `Switched base dish to ${course.nonVegVariant.dishLabel}`;
          break;
        }
        case "set_size": {
          const sz = parsePlateSize(args.size);
          if (!sz) {
            return { updated: false, message: "Choose size S, M, or L." };
          }
          store.setSize(sz, targetMeal);
          note = `Updated portion size to ${sz}`;
          break;
        }
        case "add_ingredient":
        case "remove_ingredient":
        case "add_addon":
        case "remove_addon": {
          const shouldSelect = action.startsWith("add_");
          const queryParts = itemQuery
            .split(/,|\band\b|\+/i)
            .map((p) => p.trim())
            .filter(Boolean);
          const parts = queryParts.length > 0 ? queryParts : [itemQuery];
          const appliedNotes: string[] = [];

          for (const part of parts) {
            const addonMatch = course.addons.find(
              (a) =>
                a.id.toLowerCase() === part ||
                a.name.toLowerCase().includes(part) ||
                a.fullName.toLowerCase().includes(part) ||
                part.includes(a.name.toLowerCase())
            );

            if (addonMatch) {
              store.setAddonSelected(addonMatch.id, shouldSelect, targetMeal);
              appliedNotes.push(addonMatch.fullName);
            }
          }

          if (appliedNotes.length === 0) {
            return {
              updated: false,
              message: `Could not find "${args.itemName}" in ${course.tabLabel} leaf dishes. Available dishes to add on leaf: ${course.addons
                .map((a) => a.fullName)
                .join(", ")}.`,
            };
          }
          note = `${shouldSelect ? "Added" : "Removed"} ${appliedNotes.join(", ")} on banana leaf`;
          break;
        }
        case "cook_plate": {
          store.markCooked(targetMeal);
          note = `${course.tabLabel} plate cooked hot and ready to add to cart`;
          break;
        }
        case "add_to_cart": {
          if (!usePlateStore.getState().drafts[targetMeal].isCooked) {
            usePlateStore.getState().markCooked(targetMeal);
          }
          const finalSnap = buildPlateSummarySnapshot({
            mealId: targetMeal,
            dietMode: usePlateStore.getState().dietMode,
            draft: usePlateStore.getState().drafts[targetMeal],
          });
          useCart
            .getState()
            .addConfiguredItems(BONDABITES_KITCHEN, finalSnap.cartItems);
          usePlateStore.getState().setAddedFeedback(true, targetMeal);
          if (Boolean(args.openCart) && ctx.onOpenCart) {
            ctx.onOpenCart();
          }
          ctx.onEmitCard({ kind: "plate", plate: toPlateCardData(finalSnap) });
          return {
            updated: true,
            addedToCart: true,
            plate: toPlateCardData(finalSnap),
            message: `Added ${finalSnap.baseDishLabel} (${finalSnap.sizeLabel}) plate and ${finalSnap.addons.length} side(s) to cart for Rs ${finalSnap.totalWithAddons}.`,
          };
        }
        case "reset_plate": {
          store.resetPlate(targetMeal);
          note = `Reset ${course.tabLabel} plate`;
          break;
        }
        default: {
          note = `Inspected ${course.tabLabel} plate`;
          break;
        }
      }

      const freshState = usePlateStore.getState();
      const snap = buildPlateSummarySnapshot({
        mealId: targetMeal,
        dietMode: freshState.dietMode,
        draft: freshState.drafts[targetMeal],
      });
      ctx.onEmitCard({ kind: "plate", plate: toPlateCardData(snap) });

      return {
        updated: true,
        note,
        plate: toPlateCardData(snap),
      };
    }

    case "lookup_order": {
      const orderId = String(args.orderId ?? "").trim();
      const phoneRaw = String(args.phone ?? "").trim();
      const phoneDigits =
        extractIndianTenDigits(phoneRaw) ??
        phoneRaw.replace(/\D/g, "").slice(-10);

      const { orders: historyOrders } = await fetchCustomerOrderHistory();
      const mergedLocal: NetBiteOrder[] = [];
      if (ctx.activeOrder) mergedLocal.push(ctx.activeOrder);
      for (const h of historyOrders) {
        if (!mergedLocal.some((m) => m.id === h.id)) mergedLocal.push(h);
      }

      let matchedOrders: Array<{
        id: string;
        shortCode: string;
        invoiceNumber: string;
        restaurantName: string;
        zoneLabel: string;
        status: string;
        statusLabel: string;
        paymentMethod: string;
        paymentStatus: string;
        paymentLabel: string;
        prepMode: "instant" | "standard";
        prepMins: number;
        prepLabel: string;
        canAddMissedItems: boolean;
        items: Array<{ name: string; quantity: number; price: number }>;
        foodTotal: number;
        platformFee: number;
        deliveryFee: number;
        grandTotal: number;
        savings: number;
        deliveryAddress: string;
        createdAt: string;
      }> = [];

      const mapLocal = (o: NetBiteOrder) => {
        const pay = formatPaymentLabel(o.payment_method, o.payment_status);
        const prepMode =
          o.prep_mode ?? (o.prep_mins === 0 ? "instant" : "instant");
        const prepMins =
          typeof o.prep_mins === "number"
            ? o.prep_mins
            : prepMode === "instant"
              ? 0
              : 5;
        const liveStatus = o.live_status ?? o.status ?? "new";
        return {
          id: o.id,
          shortCode: o.id.startsWith("NB-")
            ? o.id
            : o.id.slice(0, 8).toUpperCase(),
          invoiceNumber: formatInvoiceNumber(o.id, o.created_at),
          restaurantName: o.restaurant_name,
          zoneLabel: o.zone_label,
          status: liveStatus,
          statusLabel: mapStatusText(liveStatus),
          paymentMethod: o.payment_method ?? "upi_delivery",
          paymentStatus: o.payment_status ?? "pending",
          paymentLabel: pay.paymentLabel,
          prepMode,
          prepMins,
          prepLabel: formatPrepLabel(prepMode, prepMins),
          canAddMissedItems:
            liveStatus !== "cancelled" &&
            ![
              "picked_up",
              "delivered",
              "COURIER_EN_ROUTE",
              "DELIVERED",
              "CANCELLED",
            ].includes(liveStatus) &&
            getCoolingWindowRemainingSecs(o.created_at) > 0,
          items: o.items.map((it) => ({
            name: it.name,
            quantity: it.quantity,
            price: it.offline_price,
          })),
          foodTotal: o.item_total,
          platformFee: o.platform_fee,
          deliveryFee: o.delivery_fee,
          grandTotal: o.grand_total,
          savings: o.savings,
          deliveryAddress: o.delivery_address ?? o.zone_label,
          createdAt: o.created_at,
        };
      };

      for (const o of mergedLocal) {
        const cleanTarget = normalizeIdToken(orderId);
        const cleanRow = normalizeIdToken(o.id);
        const idHit =
          !orderId ||
          o.id.toLowerCase() === orderId.toLowerCase() ||
          cleanRow.startsWith(cleanTarget) ||
          cleanRow.endsWith(cleanTarget);
        const orderPhoneDigits = (o.customer_phone ?? "")
          .replace(/\D/g, "")
          .slice(-10);
        const phoneHit = !phoneDigits || orderPhoneDigits === phoneDigits;
        if (idHit && phoneHit) {
          matchedOrders.push(mapLocal(o));
        }
      }

      try {
        const qs = new URLSearchParams();
        if (orderId) qs.set("orderId", orderId);
        if (phoneDigits) qs.set("phone", phoneDigits);
        const res = await fetch(`/api/voice/orders?${qs.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const serverData = (await res.json()) as {
            orders?: Array<{
              id: string;
              shortCode: string;
              invoiceNumber: string;
              restaurantName: string;
              zoneLabel: string;
              status: string;
              paymentMethod?: string;
              paymentStatus?: string;
              prepMode?: "instant" | "standard";
              prepMins?: number;
              items: Array<{ name: string; quantity: number; price: number }>;
              foodTotal: number;
              platformFee: number;
              deliveryFee: number;
              grandTotal: number;
              deliveryAddress: string;
              createdAt: string;
            }>;
          };
          for (const row of serverData.orders ?? []) {
            if (!matchedOrders.some((m) => m.id === row.id)) {
              const pay = formatPaymentLabel(
                row.paymentMethod,
                row.paymentStatus
              );
              const prepMode =
                row.prepMode ?? (row.prepMins === 0 ? "instant" : "standard");
              const prepMins =
                typeof row.prepMins === "number" ? row.prepMins : 0;
              matchedOrders.push({
                ...row,
                paymentMethod: row.paymentMethod ?? "upi_delivery",
                paymentStatus: row.paymentStatus ?? "pending",
                paymentLabel: pay.paymentLabel,
                prepMode,
                prepMins,
                prepLabel: formatPrepLabel(prepMode, prepMins),
                canAddMissedItems: [
                  "new",
                  "accepted",
                  "preparing",
                  "ready",
                  "ORDER_CONFIRMED",
                  "KITCHEN_PREPARING",
                ].includes(row.status),
                statusLabel: mapStatusText(row.status),
                savings: Math.round(
                  row.foodTotal * 0.32 +
                    row.items.length * 12 +
                    45 -
                    row.platformFee
                ),
              });
            }
          }
        }
      } catch {
        // Keep local orders if offline
      }

      if (Boolean(args.latestOnly) && matchedOrders.length > 1) {
        matchedOrders = matchedOrders.slice(0, 1);
      } else {
        matchedOrders = matchedOrders.slice(0, 4);
      }

      if (matchedOrders.length === 0) {
        return {
          found: false,
          message:
            "No matching NetBite order was found on this device or account for that order ID or phone number.",
        };
      }

      const first = matchedOrders[0];
      ctx.onEmitCard({
        kind: "order",
        order: {
          id: first.id,
          shortCode: first.shortCode,
          invoiceNumber: first.invoiceNumber,
          restaurantName: first.restaurantName,
          statusLabel: first.statusLabel,
          paymentLabel: first.paymentLabel,
          isPaid: first.paymentStatus === "paid",
          prepLabel: first.prepLabel,
          itemsSummary: first.items
            .map((it) => `${it.quantity}x ${it.name}`)
            .join(", "),
          grandTotal: first.grandTotal,
          savings: first.savings,
        },
      });

      return {
        found: true,
        count: matchedOrders.length,
        orders: matchedOrders,
      };
    }

    case "update_active_order": {
      const action = String(args.action ?? "").trim().toLowerCase();
      const targetOrderId = String(args.orderId ?? "").trim();

      const { orders: historyOrders } = await fetchCustomerOrderHistory();
      const candidates: NetBiteOrder[] = [];
      if (ctx.activeOrder) candidates.push(ctx.activeOrder);
      for (const h of historyOrders) {
        if (!candidates.some((c) => c.id === h.id)) candidates.push(h);
      }

      const cleanTarget = normalizeIdToken(targetOrderId);
      const order = targetOrderId
        ? candidates.find(
            (c) =>
              c.id.toLowerCase() === targetOrderId.toLowerCase() ||
              normalizeIdToken(c.id).startsWith(cleanTarget) ||
              normalizeIdToken(c.id).endsWith(cleanTarget)
          )
        : candidates.find(
            (c) => !["picked_up", "delivered"].includes(c.live_status ?? "new")
          ) ?? candidates[0];

      if (!order) {
        return {
          updated: false,
          message: "No active NetBite order found to update.",
        };
      }

      const liveStatus = order.live_status ?? "new";
      if (liveStatus === "cancelled" || order.status === "CANCELLED") {
        return {
          updated: false,
          message: "This order has already been cancelled.",
        };
      }
      if (["picked_up", "delivered"].includes(liveStatus)) {
        return {
          updated: false,
          message:
            "This order has already been picked up or delivered and can no longer be modified.",
        };
      }

      const coolingSecsLeft = getCoolingWindowRemainingSecs(order.created_at);
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          order.id
        );

      if (action === "cancel_order") {
        if (coolingSecsLeft <= 0) {
          return {
            updated: false,
            message:
              "The 2-minute free cancellation cooling window has expired. Let me log a support ticket with your phone number if you still need help.",
          };
        }
        const reason =
          String(args.reason ?? "").trim() ||
          "Cancelled via voice assistant during 2-minute cooling window";

        if (isUuid) {
          const response = await fetch(
            `/api/netbite/orders/${encodeURIComponent(order.id)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "cancel", reason }),
            }
          );
          const payload = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          if (!response.ok) {
            return {
              updated: false,
              message:
                payload.error ??
                "Unable to cancel order — 2-minute cooling window may have expired.",
            };
          }
        }

        const cancelledOrder = cancelNetBiteOrder(order, reason);
        saveOrderToCustomerHistory(cancelledOrder);
        ctx.onUpdateActiveOrder?.(cancelledOrder);
        if (typeof window !== "undefined" && "BroadcastChannel" in window) {
          const ch = new BroadcastChannel("netbite_orders_realtime");
          ch.postMessage({ type: "ORDER_CANCELLED", orderId: cancelledOrder.id });
          ch.close();
        }

        return {
          updated: true,
          cancelled: true,
          orderId: cancelledOrder.id,
          statusLabel: "Cancelled Free (2-Min Window)",
          message: `Order ${cancelledOrder.restaurant_name} cancelled free within the 2-minute cooling window.`,
        };
      }

      if (action === "switch_to_instant" || action === "switch_to_standard") {
        const nextMode = action === "switch_to_instant" ? "instant" : "standard";
        const nextMins = nextMode === "instant" ? 0 : 5;
        const nextOrder: NetBiteOrder = {
          ...order,
          prep_mode: nextMode,
          prep_mins: nextMins,
        };
        saveOrderToCustomerHistory(nextOrder);
        ctx.onUpdateActiveOrder?.(nextOrder);

        if (isUuid) {
          void fetch(`/api/netbite/orders/${encodeURIComponent(order.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prep_mode: nextMode, prep_mins: nextMins }),
          }).catch(() => {});
        }

        const pay = formatPaymentLabel(
          nextOrder.payment_method,
          nextOrder.payment_status
        );
        ctx.onEmitCard({
          kind: "order",
          order: {
            id: nextOrder.id,
            shortCode: nextOrder.id.startsWith("NB-")
              ? nextOrder.id
              : nextOrder.id.slice(0, 8).toUpperCase(),
            invoiceNumber: formatInvoiceNumber(
              nextOrder.id,
              nextOrder.created_at
            ),
            restaurantName: nextOrder.restaurant_name,
            statusLabel: mapStatusText(nextOrder.live_status ?? nextOrder.status),
            paymentLabel: pay.paymentLabel,
            isPaid: pay.isPaid,
            prepLabel: formatPrepLabel(nextMode, nextMins),
            itemsSummary: nextOrder.items
              .map((it) => `${it.quantity}x ${it.name}`)
              .join(", "),
            grandTotal: nextOrder.grand_total,
            savings: nextOrder.savings,
          },
        });

        return {
          updated: true,
          orderId: nextOrder.id,
          prepMode: nextMode,
          prepMins: nextMins,
          prepLabel: formatPrepLabel(nextMode, nextMins),
        };
      }

      if (action === "add_item") {
        if (coolingSecsLeft <= 0) {
          return {
            updated: false,
            message:
              "The 2-minute cooling window has expired, so new items cannot be added to this order anymore.",
          };
        }
        const itemQuery = String(args.itemName ?? "").trim().toLowerCase();
        const menuItemId = String(args.menuItemId ?? "").trim();

        const sidePool: NetBiteMenuItem[] = [
          ...ALL_MENU_SIDES.map((s) => sideOptionToMenuItem(s, order.restaurant_id)),
          SPEED_UP_MENU_ITEM,
        ];
        const restaurants = await resolveCatalog(ctx.restaurants);
        const restItems =
          restaurants.find((r) => r.id === order.restaurant_id)?.items ?? [];
        const allPool = [...restItems, ...sidePool];

        const matched = allPool.find(
          (it) =>
            (menuItemId && it.id === menuItemId) ||
            (itemQuery && it.name.toLowerCase() === itemQuery) ||
            (itemQuery && it.name.toLowerCase().includes(itemQuery)) ||
            (itemQuery && it.description.toLowerCase().includes(itemQuery))
        );

        if (!matched) {
          return {
            updated: false,
            message: `Could not find "${args.itemName ?? ""}" to add during cooling time. Popular cooling & quick items include: Iced Cold Coffee (Rs 45), Cooling Curd (Rs 15), Onion Raita (Rs 15), Semiya Payasam (Rs 25), Masala Tea (Rs 12), Filter Coffee (Rs 15), Chicken 65 (Rs 55).`,
          };
        }

        const updatedOrder = appendWaitItemToOrder(order, {
          menu_item_id: matched.id,
          name: matched.name,
          offline_price: matched.offline_price,
          other_app_price: matched.other_app_price,
          is_veg: matched.is_veg,
        });
        saveOrderToCustomerHistory(updatedOrder);
        ctx.onUpdateActiveOrder?.(updatedOrder);

        if (isUuid) {
          try {
            await fetch(`/api/netbite/orders/${encodeURIComponent(order.id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ menu_item_id: matched.id }),
            });
          } catch {
            // Local history preserved even offline
          }
        }

        const pay = formatPaymentLabel(
          updatedOrder.payment_method,
          updatedOrder.payment_status
        );
        ctx.onEmitCard({
          kind: "order",
          order: {
            id: updatedOrder.id,
            shortCode: updatedOrder.id.startsWith("NB-")
              ? updatedOrder.id
              : updatedOrder.id.slice(0, 8).toUpperCase(),
            invoiceNumber: formatInvoiceNumber(
              updatedOrder.id,
              updatedOrder.created_at
            ),
            restaurantName: updatedOrder.restaurant_name,
            statusLabel: mapStatusText(
              updatedOrder.live_status ?? updatedOrder.status
            ),
            paymentLabel: pay.paymentLabel,
            isPaid: pay.isPaid,
            prepLabel: formatPrepLabel(
              updatedOrder.prep_mode,
              updatedOrder.prep_mins
            ),
            itemsSummary: updatedOrder.items
              .map((it) => `${it.quantity}x ${it.name}`)
              .join(", "),
            grandTotal: updatedOrder.grand_total,
            savings: updatedOrder.savings,
          },
        });

        return {
          updated: true,
          addedItem: matched.name,
          unitPriceInr: matched.offline_price,
          newGrandTotalInr: updatedOrder.grand_total,
          paymentLabel: pay.paymentLabel,
        };
      }

      return {
        updated: false,
        message: "Use action 'switch_to_instant', 'switch_to_standard', or 'add_item'.",
      };
    }

    case "search_restaurants_and_menu": {
      const restaurants = await resolveCatalog(ctx.restaurants);
      const rawQuery = String(args.query ?? "").trim().toLowerCase();
      const dietRaw = String(args.diet ?? "").trim().toLowerCase();
      const asksNonVeg =
        dietRaw === "nonveg" ||
        dietRaw === "non-veg" ||
        /\bnon[\s-]?veg\b/i.test(rawQuery);
      const vegOnly =
        Boolean(args.vegOnly) ||
        dietRaw === "veg" ||
        (!asksNonVeg && /\bveg\b/i.test(rawQuery));
      const nonVegOnly = asksNonVeg;

      const maxPrice =
        typeof args.maxPrice === "number" && args.maxPrice > 0
          ? args.maxPrice
          : Number.POSITIVE_INFINITY;
      const zoneFilter = String(args.zone ?? "").trim().toLowerCase();

      const queryTokens = rawQuery
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && t !== "veg" && t !== "non" && t !== "nonveg");

      const scored: Array<{ score: number; card: VoiceMenuCardData }> = [];

      for (const rest of restaurants) {
        if (
          zoneFilter &&
          !rest.zone.toLowerCase().includes(zoneFilter) &&
          !rest.address.toLowerCase().includes(zoneFilter)
        ) {
          continue;
        }
        const restHay = `${rest.name} ${rest.category} ${rest.zone} ${rest.cuisines.join(" ")}`.toLowerCase();

        for (const item of rest.items) {
          if (vegOnly && !item.is_veg) continue;
          if (nonVegOnly && item.is_veg) continue;
          if (item.offline_price > maxPrice) continue;

          const itemHay = `${item.name} ${item.description}`.toLowerCase();
          let score = 0;
          if (queryTokens.length === 0) {
            score = 1;
          } else {
            for (const tok of queryTokens) {
              if (item.name.toLowerCase().includes(tok)) score += 3;
              else if (itemHay.includes(tok)) score += 2;
              else if (restHay.includes(tok)) score += 1;
            }
          }

          if (score === 0) continue;

          scored.push({
            score,
            card: {
              restaurantId: rest.id,
              restaurantName: rest.name,
              itemId: item.id,
              itemName: item.name,
              offlinePrice: item.offline_price,
              otherAppPrice: item.other_app_price,
              isVeg: item.is_veg,
              zone: rest.zone,
            },
          });
        }
      }

      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, 6).map((s) => s.card);

      if (top.length > 0) {
        ctx.onEmitCard({ kind: "menu", items: top.slice(0, 4) });
      }

      return {
        found: top.length > 0,
        activeZone: ctx.selectedZone.label,
        totalMatches: scored.length,
        dishes: top,
        message:
          top.length === 0
            ? `No dishes matched "${rawQuery || "your criteria"}" right now.`
            : undefined,
      };
    }

    case "calculate_savings_comparison": {
      const foodTotal = Math.max(1, Number(args.foodTotal ?? 240));
      const distanceKm = Math.max(0.5, Number(args.distanceKm ?? 2));
      const itemCount = Math.max(1, Math.round(Number(args.itemCount ?? 2)));
      const deliveryFee = calcCourierFee(distanceKm);
      const netBiteTotal = foodTotal + NETBITE_FLAT_PLATFORM_FEE + deliveryFee;
      const otherFoodTotal = Math.round(foodTotal * 1.32);
      const otherPackaging = itemCount * 12;
      const otherFeesAndTip = 45;
      const otherAppsTotal =
        otherFoodTotal + otherPackaging + otherFeesAndTip + deliveryFee;
      const savings = Math.max(0, otherAppsTotal - netBiteTotal);

      return {
        foodCounterTotal: foodTotal,
        netBitePlatformFee: NETBITE_FLAT_PLATFORM_FEE,
        directBikeCourierFee: deliveryFee,
        netBiteGrandTotal: netBiteTotal,
        otherAppsEstimatedTotal: otherAppsTotal,
        estimatedSavingsInr: savings,
        breakdownNote:
          "NetBite passes exact counter prices with Rs 0 markup, Rs 0 packaging inflation, and Rs 0 forced tip.",
      };
    }

    case "add_item_to_cart": {
      const restaurants = await resolveCatalog(ctx.restaurants);
      const restId = String(args.restaurantId ?? "").trim();
      const itemId = String(args.itemId ?? "").trim();
      const itemName = String(args.itemName ?? "").trim().toLowerCase();
      const quantity = Math.min(
        10,
        Math.max(1, Math.round(Number(args.quantity ?? 1)))
      );
      const openCart = Boolean(args.openCart);

      let matchedRest: NetBiteRestaurant | undefined;
      let matchedItem: NetBiteMenuItem | undefined;

      for (const rest of restaurants) {
        if (restId && rest.id !== restId) continue;
        const found = rest.items.find(
          (it) =>
            (itemId && it.id === itemId) ||
            (itemName && it.name.toLowerCase() === itemName) ||
            (itemName && it.name.toLowerCase().includes(itemName))
        );
        if (found) {
          matchedRest = rest;
          matchedItem = found;
          break;
        }
      }

      if (!matchedRest || !matchedItem) {
        return {
          added: false,
          message:
            "Could not find that exact item in live Chennai kitchens. Search the menu first to verify the exact dish.",
        };
      }

      if (ctx.onAddItem) {
        for (let i = 0; i < quantity; i += 1) {
          ctx.onAddItem(matchedRest, matchedItem);
        }
      } else {
        useCart.getState().addStorefrontItem(matchedRest, matchedItem, quantity);
      }

      if (openCart && ctx.onOpenCart) {
        ctx.onOpenCart();
      }

      return {
        added: true,
        restaurantName: matchedRest.name,
        itemName: matchedItem.name,
        quantity,
        unitPriceInr: matchedItem.offline_price,
        lineTotalInr: matchedItem.offline_price * quantity,
      };
    }

    case "filter_storefront": {
      const term = String(args.searchTerm ?? "").trim();
      if (ctx.onApplySearch) {
        ctx.onApplySearch(term);
        return { applied: true, searchTerm: term };
      }
      return {
        applied: false,
        searchTerm: term,
        message: "Storefront search is available on the home page.",
      };
    }

    case "create_support_ticket": {
      const payload = {
        customerName: String(args.customerName ?? "").trim(),
        customerPhone: String(args.customerPhone ?? "").trim(),
        orderId: String(args.orderId ?? "").trim() || undefined,
        category: String(args.category ?? "other").trim(),
        preferredResolution: String(
          args.preferredResolution ?? "callback"
        ).trim(),
        priority: String(args.priority ?? "normal").trim(),
        language: String(args.language ?? "en").trim(),
        summary: String(args.summary ?? "").trim(),
        transcriptExcerpt: ctx.recentTranscript.slice(-1000) || undefined,
      };

      const res = await fetch("/api/support-tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        persisted?: string;
        ticket?: SupportTicketRecord;
        error?: string;
      };

      if (!res.ok || !data.ticket) {
        return {
          created: false,
          error: data.error ?? "Could not log support ticket.",
        };
      }

      saveSupportTicketLocally(data.ticket);
      ctx.onEmitCard({ kind: "ticket", ticket: data.ticket });

      return {
        created: true,
        ticketCode: data.ticket.ticket_code,
        status: data.ticket.status,
        persisted: data.persisted ?? "memory",
        category: data.ticket.category,
        preferredResolution: data.ticket.preferred_resolution,
      };
    }

    case "check_support_ticket": {
      const ticketCode = String(args.ticketCode ?? "").trim().toUpperCase();
      const phone = String(args.phone ?? "").trim();

      const local = getLocalSupportTickets().filter((t) => {
        if (ticketCode && t.ticket_code.toUpperCase() === ticketCode) return true;
        if (phone) {
          const digits = phone.replace(/\D/g, "").slice(-10);
          if (
            digits &&
            t.customer_phone.replace(/\D/g, "").slice(-10) === digits
          ) {
            return true;
          }
        }
        return !ticketCode && !phone;
      });

      let merged = [...local];
      try {
        const qs = new URLSearchParams();
        if (ticketCode) qs.set("ticketCode", ticketCode);
        if (phone) qs.set("phone", phone);
        const res = await fetch(`/api/support-tickets?${qs.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = (await res.json()) as { tickets?: SupportTicketRecord[] };
          for (const t of data.tickets ?? []) {
            if (!merged.some((m) => m.ticket_code === t.ticket_code)) {
              merged.push(t);
            }
          }
        }
      } catch {
        // Keep local tickets if offline
      }

      merged = merged.slice(0, 5);
      if (merged.length === 0) {
        return {
          found: false,
          message:
            "No support tickets found matching that code or phone number.",
        };
      }

      ctx.onEmitCard({ kind: "ticket", ticket: merged[0] });
      return {
        found: true,
        tickets: merged.map((t) => ({
          ticketCode: t.ticket_code,
          status: t.status,
          category: t.category,
          preferredResolution: t.preferred_resolution,
          summary: t.summary,
          adminNotes: t.admin_notes,
          createdAt: t.created_at,
        })),
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

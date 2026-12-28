"use client";

import { formatInvoiceNumber } from "@/lib/invoice";
import {
  calcCourierFee,
  NETBITE_FLAT_PLATFORM_FEE,
  type ChennaiZone,
  type NetBiteMenuItem,
  type NetBiteOrder,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import { extractIndianTenDigits } from "@/lib/phone";
import {
  getLocalSupportTickets,
  saveSupportTicketLocally,
} from "@/lib/support-tickets";
import type { SupportTicketRecord } from "@/lib/support-ticket-types";
import { fetchCustomerOrderHistory } from "@/lib/supabase";
import { useCart } from "@/store/cart";

export interface VoiceOrderCardData {
  id: string;
  shortCode: string;
  invoiceNumber: string;
  restaurantName: string;
  statusLabel: string;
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

export type VoiceActionCard =
  | { kind: "order"; order: VoiceOrderCardData }
  | { kind: "menu"; items: VoiceMenuCardData[] }
  | { kind: "ticket"; ticket: SupportTicketRecord };

export interface VoiceToolContext {
  restaurants: NetBiteRestaurant[];
  selectedZone: ChennaiZone;
  recentTranscript: string;
  onAddItem?: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  onApplySearch?: (query: string) => void;
  onOpenCart?: () => void;
  onEmitCard: (card: VoiceActionCard) => void;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  new: "Sent to Kitchen",
  accepted: "Kitchen Accepted",
  preparing: "Preparing Fresh",
  ready: "Ready for Pickup",
  picked_up: "Courier En Route",
  delivered: "Delivered",
  ORDER_CONFIRMED: "Sent to Kitchen",
  KITCHEN_PREPARING: "Preparing Fresh",
  COURIER_EN_ROUTE: "Courier En Route",
  DELIVERED: "Delivered",
};

function mapStatusText(raw?: string): string {
  if (!raw) return "Sent to Kitchen";
  return ORDER_STATUS_LABELS[raw] ?? raw;
}

function normalizeIdToken(s: string): string {
  return s.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

async function resolveCatalog(
  current: NetBiteRestaurant[]
): Promise<NetBiteRestaurant[]> {
  if (current.length > 0) return current;
  try {
    const res = await fetch("/api/voice/catalog", { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { restaurants?: NetBiteRestaurant[] };
    return Array.isArray(data.restaurants) ? data.restaurants : [];
  } catch {
    return [];
  }
}

export async function executeVoiceTool(
  name: string,
  args: Record<string, unknown>,
  ctx: VoiceToolContext
): Promise<Record<string, unknown>> {
  switch (name) {
    case "lookup_order": {
      const orderId = String(args.orderId ?? "").trim();
      const phoneRaw = String(args.phone ?? "").trim();
      const phoneDigits = extractIndianTenDigits(phoneRaw) ?? phoneRaw.replace(/\D/g, "").slice(-10);

      const { orders: localOrders } = await fetchCustomerOrderHistory();
      let matchedOrders: Array<{
        id: string;
        shortCode: string;
        invoiceNumber: string;
        restaurantName: string;
        zoneLabel: string;
        status: string;
        statusLabel: string;
        items: Array<{ name: string; quantity: number; price: number }>;
        foodTotal: number;
        platformFee: number;
        deliveryFee: number;
        grandTotal: number;
        savings: number;
        deliveryAddress: string;
        createdAt: string;
      }> = [];

      const mapLocal = (o: NetBiteOrder) => ({
        id: o.id,
        shortCode: o.id.startsWith("NB-") ? o.id : o.id.slice(0, 8).toUpperCase(),
        invoiceNumber: formatInvoiceNumber(o.id, o.created_at),
        restaurantName: o.restaurant_name,
        zoneLabel: o.zone_label,
        status: o.live_status ?? o.status,
        statusLabel: mapStatusText(o.live_status ?? o.status),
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
      });

      for (const o of localOrders) {
        const cleanTarget = normalizeIdToken(orderId);
        const cleanRow = normalizeIdToken(o.id);
        const idHit =
          !orderId ||
          o.id.toLowerCase() === orderId.toLowerCase() ||
          cleanRow.startsWith(cleanTarget) ||
          cleanRow.endsWith(cleanTarget);
        const orderPhoneDigits = (o.customer_phone ?? "").replace(/\D/g, "").slice(-10);
        const phoneHit = !phoneDigits || orderPhoneDigits === phoneDigits;
        if (idHit && phoneHit) {
          matchedOrders.push(mapLocal(o));
        }
      }

      // Also check server endpoint for live Supabase / DemoStore matches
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
              matchedOrders.push({
                ...row,
                statusLabel: mapStatusText(row.status),
                savings: Math.round(row.foodTotal * 0.32 + row.items.length * 12 + 45 - row.platformFee),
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

    case "search_restaurants_and_menu": {
      const restaurants = await resolveCatalog(ctx.restaurants);
      if (restaurants.length === 0) {
        return {
          found: false,
          restaurants: [],
          message:
            "No partner shops are published live on the storefront yet. Partners can onboard at the Vendor Portal.",
        };
      }

      const query = String(args.query ?? "").trim().toLowerCase();
      const vegOnly = Boolean(args.vegOnly);
      const maxPrice =
        typeof args.maxPrice === "number" && args.maxPrice > 0
          ? args.maxPrice
          : Number.POSITIVE_INFINITY;
      const zoneFilter = String(args.zone ?? "").trim().toLowerCase();

      const matches: VoiceMenuCardData[] = [];

      for (const rest of restaurants) {
        if (
          zoneFilter &&
          !rest.zone.toLowerCase().includes(zoneFilter) &&
          !rest.address.toLowerCase().includes(zoneFilter)
        ) {
          continue;
        }
        const restMatch =
          !query ||
          rest.name.toLowerCase().includes(query) ||
          rest.category.toLowerCase().includes(query) ||
          rest.cuisines.some((c) => c.toLowerCase().includes(query));

        for (const item of rest.items) {
          if (vegOnly && !item.is_veg) continue;
          if (item.offline_price > maxPrice) continue;
          const itemMatch =
            restMatch ||
            item.name.toLowerCase().includes(query) ||
            item.description.toLowerCase().includes(query);
          if (!itemMatch) continue;

          matches.push({
            restaurantId: rest.id,
            restaurantName: rest.name,
            itemId: item.id,
            itemName: item.name,
            offlinePrice: item.offline_price,
            otherAppPrice: item.other_app_price,
            isVeg: item.is_veg,
            zone: rest.zone,
          });
        }
      }

      const top = matches.slice(0, 6);
      if (top.length > 0) {
        ctx.onEmitCard({ kind: "menu", items: top.slice(0, 4) });
      }

      return {
        found: top.length > 0,
        activeZone: ctx.selectedZone.label,
        totalMatches: matches.length,
        dishes: top,
        message:
          top.length === 0
            ? `No dishes matched "${query || "your criteria"}" right now.`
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
      const quantity = Math.min(10, Math.max(1, Math.round(Number(args.quantity ?? 1))));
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
        // Fallback to Zustand cart store on /restaurant/[id] or /cart pages
        const store = useCart.getState();
        store.setRestaurant({
          id: matchedRest.id,
          name: matchedRest.name,
          lat: matchedRest.lat,
          lng: matchedRest.lng,
          prepMins: matchedRest.prep_mins,
        });
        store.addItem(
          {
            menu_item_id: matchedItem.id,
            name: matchedItem.name,
            offline_price: matchedItem.offline_price,
            is_veg: matchedItem.is_veg,
          },
          quantity
        );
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
          if (digits && t.customer_phone.replace(/\D/g, "").slice(-10) === digits) {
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
            const index = merged.findIndex((m) => m.ticket_code === t.ticket_code);
            if (index === -1) merged.push(t);
            else merged[index] = t;
          }
        }
      } catch {
        // Keep local tickets if offline
      }

      merged = merged.slice(0, 5);
      if (merged.length === 0) {
        return {
          found: false,
          message: "No support tickets found matching that code or phone number.",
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

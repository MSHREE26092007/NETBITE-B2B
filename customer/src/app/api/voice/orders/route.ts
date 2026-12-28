import { NextRequest, NextResponse } from "next/server";
import { receiptIds } from "@/lib/order-access";
import { createClient } from "@supabase/supabase-js";
import { getDemoStore, isDemoMode } from "@/lib/demo/data";
import { formatInvoiceNumber } from "@/lib/invoice";
import { createServerSupabase } from "@/lib/supabase/server";

interface VoiceOrderSummary {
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
}

function getOptionalServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normalizeSuffix(id: string): string {
  return id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const orderIdQuery = (searchParams.get("orderId") ?? "").trim();
  const phoneDigits = (searchParams.get("phone") ?? "").replace(/\D/g, "").slice(-10);

  const results: VoiceOrderSummary[] = [];
  const seenIds = new Set<string>();

  if (isDemoMode()) {
    const store = getDemoStore();
    for (const o of store.orders) {
      const rest = store.restaurants.find((r) => r.id === o.restaurant_id);
      const user = store.users.find((u) => u.id === o.customer_id);
      const matchesId =
        orderIdQuery &&
        (o.id.toLowerCase() === orderIdQuery.toLowerCase() ||
          normalizeSuffix(o.id).endsWith(normalizeSuffix(orderIdQuery)) ||
          normalizeSuffix(o.id).startsWith(normalizeSuffix(orderIdQuery)));
      const matchesPhone =
        phoneDigits &&
        (user?.phone ?? "").replace(/\D/g, "").slice(-10) === phoneDigits;
      if (
        (orderIdQuery || phoneDigits) &&
        !matchesId &&
        !matchesPhone
      ) {
        continue;
      }
      const createdAt = o.created_at ?? new Date().toISOString();
      seenIds.add(o.id);
      results.push({
        id: o.id,
        shortCode: o.id.slice(0, 8).toUpperCase(),
        invoiceNumber: formatInvoiceNumber(o.id, createdAt),
        restaurantName: rest?.name ?? "NetBite Partner Kitchen",
        zoneLabel: o.drop_address?.area ?? "Chennai",
        status: o.order_status,
        items: (o.items ?? []).map((it) => ({
          name: it.name,
          quantity: Number(it.quantity),
          price: Number(it.offline_price),
        })),
        foodTotal: Number(o.item_total),
        platformFee: Number(o.platform_fee),
        deliveryFee: Number(o.delivery_fee),
        grandTotal: Number(o.grand_total),
        deliveryAddress: o.drop_address?.line1 ?? "Chennai",
        createdAt,
      });
    }
  }

  const serverSupabase = await createServerSupabase();
  let authUserId: string | null = null;
  if (serverSupabase) {
    try {
      const { data } = await serverSupabase.auth.getUser();
      authUserId = data.user?.id ?? null;
    } catch {
      authUserId = null;
    }
  }

  const reader = getOptionalServiceClient() ?? serverSupabase;
  if (reader) {
    try {
      let query = reader
        .from("orders")
        .select(
          "id, restaurant_id, customer_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, created_at, restaurant:restaurants(name, area)"
        )
        .order("created_at", { ascending: false })
        .limit(30);

      const receipts = receiptIds(req, "order");
      if (authUserId && receipts.length) {
        query = query.or(`customer_id.eq.${authUserId},id.in.(${receipts.join(",")})`);
      } else if (authUserId) {
        query = query.eq("customer_id", authUserId);
      } else if (receipts.length) {
        query = query.in("id", receipts);
      } else {
        return NextResponse.json({ orders: results.slice(0, 10) });
      }
      const { data } = await query;
      const cleanIdQuery = normalizeSuffix(orderIdQuery);

      for (const raw of (data ?? []) as Array<Record<string, unknown>>) {
        const id = String(raw.id ?? "");
        if (!id || seenIds.has(id)) continue;

        if (orderIdQuery) {
          const cleanId = normalizeSuffix(id);
          const idMatches =
            id.toLowerCase() === orderIdQuery.toLowerCase() ||
            cleanId.startsWith(cleanIdQuery) ||
            cleanId.endsWith(cleanIdQuery);
          if (!idMatches) continue;
        }

        if (phoneDigits) {
          const rowDigits = String(raw.customer_phone ?? "")
            .replace(/\D/g, "")
            .slice(-10);
          if (rowDigits !== phoneDigits) continue;
        }

        const restObj = raw.restaurant as
          | { name?: string; area?: string }
          | null
          | undefined;
        const foodTotal = Number(raw.food_total ?? 0);
        const platformFee = Number(raw.platform_fee ?? 15);
        const grandTotal = Number(raw.grand_total ?? foodTotal + platformFee);
        const deliveryFee = Math.max(0, grandTotal - foodTotal - platformFee);
        const rawItems = Array.isArray(raw.items)
          ? (raw.items as Array<{
              name?: string;
              quantity?: number;
              offline_price?: number;
            }>)
          : [];

        seenIds.add(id);
        results.push({
          id,
          shortCode: id.slice(0, 8).toUpperCase(),
          invoiceNumber: formatInvoiceNumber(
            id,
            String(raw.created_at ?? new Date().toISOString())
          ),
          restaurantName: restObj?.name ?? "NetBite Partner Kitchen",
          zoneLabel: restObj?.area ?? "Chennai",
          status: String(raw.status ?? "new"),
          items: rawItems.map((it) => ({
            name: String(it.name ?? "Item"),
            quantity: Number(it.quantity ?? 1),
            price: Number(it.offline_price ?? 0),
          })),
          foodTotal,
          platformFee,
          deliveryFee,
          grandTotal,
          deliveryAddress: String(raw.delivery_address ?? "Chennai"),
          createdAt: String(raw.created_at ?? new Date().toISOString()),
        });
      }
    } catch {
      // Resilient fallback if Supabase is unreachable
    }
  }

  return NextResponse.json({ orders: results.slice(0, 10) });
}

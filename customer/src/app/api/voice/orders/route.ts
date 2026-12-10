import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getDemoStore, isDemoMode } from "@/lib/demo/data";
import { formatInvoiceNumber } from "@/lib/invoice";
import { isSchemaColumnError } from "@/lib/netbite-order-server";
import { unpackOrderRowMetadata } from "@/lib/order-meta";
import { createServerSupabase } from "@/lib/supabase/server";

interface VoiceOrderSummary {
  id: string;
  shortCode: string;
  invoiceNumber: string;
  restaurantName: string;
  zoneLabel: string;
  status: string;
  paymentMethod: "cod" | "upi_delivery" | "razorpay";
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  prepMode: "instant" | "standard";
  prepMins: number;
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

function parsePaymentMethod(raw: unknown): "cod" | "upi_delivery" | "razorpay" {
  if (raw === "cod" || raw === "razorpay") return raw;
  return "upi_delivery";
}

function parsePaymentStatus(
  raw: unknown
): "pending" | "paid" | "failed" | "refunded" {
  if (raw === "paid" || raw === "failed" || raw === "refunded") return raw;
  return "pending";
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const orderIdQuery = (searchParams.get("orderId") ?? "").trim();
  const phoneDigits = (searchParams.get("phone") ?? "")
    .replace(/\D/g, "")
    .slice(-10);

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
      if ((orderIdQuery || phoneDigits) && !matchesId && !matchesPhone) {
        continue;
      }
      const createdAt = o.created_at ?? new Date().toISOString();
      const prepMins =
        typeof o.prep_mins === "number" ? o.prep_mins : 0;
      seenIds.add(o.id);
      results.push({
        id: o.id,
        shortCode: o.id.slice(0, 8).toUpperCase(),
        invoiceNumber: formatInvoiceNumber(o.id, createdAt),
        restaurantName: rest?.name ?? "NetBite Partner Kitchen",
        zoneLabel: o.drop_address?.area ?? "Chennai",
        status: o.order_status,
        paymentMethod: parsePaymentMethod(o.payment_method),
        paymentStatus: parsePaymentStatus(o.payment_status),
        prepMode: prepMins === 0 ? "instant" : "standard",
        prepMins,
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
      const buildQuery = (cols: string) => {
        let query = reader
          .from("orders")
          .select(cols)
          .order("created_at", { ascending: false })
          .limit(30);

        if (!orderIdQuery && !phoneDigits) {
          if (!authUserId) {
            return null;
          }
          query = query.eq("customer_id", authUserId);
        } else if (phoneDigits && !orderIdQuery) {
          query = query.ilike("customer_phone", `%${phoneDigits}`);
        }
        return query;
      };

      const extendedCols =
        "id, restaurant_id, customer_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, payment_method, payment_status, prep_mins, created_at, restaurant:restaurants(name, area)";
      const baseCols =
        "id, restaurant_id, customer_id, customer_name, customer_phone, delivery_address, items, food_total, platform_fee, grand_total, status, created_at, restaurant:restaurants(name, area)";

      const q1 = buildQuery(extendedCols);
      if (!q1) {
        return NextResponse.json({ orders: results.slice(0, 10) });
      }

      const firstRes = await q1;
      let data = firstRes.data;
      if (firstRes.error && isSchemaColumnError(firstRes.error)) {
        const q2 = buildQuery(baseCols);
        if (q2) {
          const retry = await q2;
          data = retry.data;
        }
      }

      const cleanIdQuery = normalizeSuffix(orderIdQuery);

      for (const raw of (data ?? []) as unknown as Array<Record<string, unknown>>) {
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

        const unpacked = unpackOrderRowMetadata<{
          name?: string;
          quantity?: number;
          offline_price?: number;
        }>(raw);
        const restObj = raw.restaurant as
          | { name?: string; area?: string }
          | null
          | undefined;
        const foodTotal = Number(raw.food_total ?? 0);
        const platformFee = Number(raw.platform_fee ?? 15);
        const grandTotal = Number(raw.grand_total ?? foodTotal + platformFee);
        const deliveryFee =
          typeof unpacked.meta.delivery_fee === "number"
            ? unpacked.meta.delivery_fee
            : Math.max(0, grandTotal - foodTotal - platformFee);
        const rawItems = unpacked.items;
        const prepMins =
          typeof unpacked.meta.prep_mins === "number" && unpacked.meta.prep_mins > 0
            ? unpacked.meta.prep_mins
            : 15;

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
          paymentMethod: parsePaymentMethod(unpacked.meta.payment_method ?? raw.payment_method),
          paymentStatus: parsePaymentStatus(unpacked.meta.payment_status ?? raw.payment_status),
          prepMode: "standard",
          prepMins,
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

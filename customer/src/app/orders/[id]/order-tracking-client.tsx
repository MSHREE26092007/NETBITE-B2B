"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Phone } from "lucide-react";
import { OrderTracker } from "@/components/order-tracker";
import { Badge, Button } from "@/components/ui";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Order } from "@/lib/types";
import { formatINR } from "@/lib/utils";

export function OrderTrackingClient({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${id}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        order?: Order | null;
        error?: string;
      };
      if (!res.ok) {
        if (res.status === 403) {
          setErrorMsg(
            "Sign in with the account that placed this order (or open from the ordering browser) to view live tracking."
          );
        } else if (res.status === 404) {
          setErrorMsg("We could not find this order.");
        } else {
          setErrorMsg(data.error ?? "Unable to load live order status.");
        }
        setOrder(null);
        return;
      }
      if (!data.order) {
        setErrorMsg("Order details are currently unavailable.");
        setOrder(null);
        return;
      }
      setOrder(data.order);
      setErrorMsg(null);
    } catch {
      setErrorMsg("Network error while loading order status.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refresh();
    });
    const supabase = createBrowserSupabase();

    if (supabase) {
      const channel = supabase
        .channel(`order-${id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "orders",
            filter: `id=eq.${id}`,
          },
          () => refresh()
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "deliveries",
            filter: `order_id=eq.${id}`,
          },
          () => refresh()
        )
        .subscribe();

      return () => {
        cancelled = true;
        void supabase.removeChannel(channel);
      };
    }

    const t = setInterval(refresh, 2000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [id, refresh]);

  if (loading && !order && !errorMsg) {
    return <div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />;
  }

  if (errorMsg || !order) {
    return (
      <div className="space-y-4 rounded-2xl border border-rose-200 bg-white p-6 text-center">
        <p className="font-[family-name:var(--font-display)] text-lg font-bold text-slate-900">
          Unable to open order #{id.slice(0, 8)}
        </p>
        <p className="text-sm text-slate-600">
          {errorMsg ?? "Order details are currently unavailable."}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Link href="/orders">
            <Button variant="outline">View my orders</Button>
          </Link>
          <Link href="/">
            <Button>Back to kitchens</Button>
          </Link>
        </div>
      </div>
    );
  }

  const delivery = order.delivery;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          Live tracking
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-slate-900">
          Order #{order.id.slice(0, 8)}
        </h1>
        <p className="text-sm text-slate-500">
          {order.restaurant?.name ?? "Restaurant"} ·{" "}
          {formatINR(Number(order.grand_total))}
          {typeof order.prep_mins === "number" && order.prep_mins > 0
            ? ` · Est. prep ~${order.prep_mins} mins`
            : ""}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone={order.payment_status === "paid" ? "emerald" : "amber"}>
            {order.payment_status === "paid"
              ? "Payment Paid"
              : order.payment_method === "cod"
                ? "Cash on Delivery · Payment Pending"
                : order.payment_method === "upi_delivery"
                  ? "UPI on Delivery · Payment Pending"
                  : `Payment ${order.payment_status}`}
          </Badge>
          {order.estimated_savings ? (
            <Badge tone="emerald">
              Saved ~{formatINR(Number(order.estimated_savings))}
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <OrderTracker status={order.order_status} />
      </div>

      {delivery &&
        (delivery.rider_name || delivery.dispatch_status === "rider_assigned") && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Rider dispatched
            </p>
            <p className="mt-1 font-[family-name:var(--font-display)] text-lg font-bold text-slate-900">
              {delivery.rider_name ?? "Assigning…"}
            </p>
            {delivery.rider_phone && (
              <a
                href={`tel:${delivery.rider_phone}`}
                className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800"
              >
                <Phone className="h-4 w-4" />
                {delivery.rider_phone}
              </a>
            )}
            {delivery.tracking_url && (
              <a
                href={delivery.tracking_url}
                target="_blank"
                rel="noreferrer"
                className="mt-2 flex items-center gap-1 text-sm font-semibold text-slate-900 underline"
              >
                Open tracking link <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
        <p className="font-semibold text-slate-900">Items</p>
        <ul className="mt-2 space-y-1 text-slate-600">
          {order.items.map((i) => (
            <li key={i.menu_item_id}>
              {i.quantity}× {i.name}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Drop:{" "}
          {[
            order.drop_address.line1,
            order.drop_address.area,
            order.drop_address.city,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Link href="/orders">
          <Button variant="outline" className="w-full">
            All orders & receipts
          </Button>
        </Link>
        <Link href="/">
          <Button className="w-full">Order more food</Button>
        </Link>
      </div>
    </div>
  );
}

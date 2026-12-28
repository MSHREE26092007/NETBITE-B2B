"use client";

import { useCallback, useEffect, useState } from "react";
import { refreshWhileVisible } from "../../../../../shared/order-flow";
import Link from "next/link";
import { ExternalLink, Phone } from "lucide-react";
import { OrderTracker } from "@/components/order-tracker";
import { Badge, Button } from "@/components/ui";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Order } from "@/lib/types";
import { formatINR } from "@/lib/utils";

export function OrderTrackingClient({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);

  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!res.ok) {
        setError(res.status === 403 ? "Open this order on the device used at checkout." : "Unable to load this order.");
        return;
      }
      const data = await res.json();
      setOrder(data.order);
      setError("");
    } catch {
      setError("Waiting for a connection to update your order.");
    }
  }, [id]);

  useEffect(() => {
    void refresh();
    const stop = refreshWhileVisible(refresh, 5000);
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
        stop();
        void supabase.removeChannel(channel);
      };
    }

    return stop;
  }, [id, refresh]);

  if (error) return <p role="alert">{error} <Link href="/orders" className="underline">Order history</Link></p>;
  if (!order) {
    return <div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />;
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
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone={order.payment_status === "paid" ? "emerald" : "amber"}>
            Payment {order.payment_status}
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
          Drop: {order.delivery_address ?? [order.drop_address?.line1, order.drop_address?.area].filter(Boolean).join(", ")}
        </p>
      </div>

      <Link href="/">
        <Button variant="outline" className="w-full">
          Order more food
        </Button>
      </Link>
    </div>
  );
}

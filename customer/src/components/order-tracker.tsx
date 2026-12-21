"use client";

import { Check } from "lucide-react";
import type { OrderStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS: OrderStatus[] = [
  "ORDER_PLACED",
  "RESTAURANT_ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "RIDER_ASSIGNED",
  "PICKED_UP",
  "DELIVERED",
];

const LABELS: Record<OrderStatus, string> = {
  ORDER_PLACED: "Order placed",
  RESTAURANT_ACCEPTED: "Restaurant accepted",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
  RIDER_ASSIGNED: "Rider assigned",
  PICKED_UP: "Picked up",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function OrderTracker({ status }: { status: OrderStatus }) {
  if (status === "CANCELLED") {
    return (
      <div className="rounded-2xl bg-rose-50 p-4 text-sm font-semibold text-rose-700 ring-1 ring-rose-100">
        Order cancelled
      </div>
    );
  }

  const current = STEPS.indexOf(status);

  return (
    <ol className="space-y-0">
      {STEPS.map((step, i) => {
        const done = i <= current;
        const active = i === current;
        return (
          <li key={step} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold",
                  done
                    ? "bg-emerald-500 text-white"
                    : "bg-slate-100 text-slate-400"
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              {i < STEPS.length - 1 && (
                <span
                  className={cn(
                    "my-1 w-0.5 flex-1 min-h-6",
                    i < current ? "bg-emerald-400" : "bg-slate-200"
                  )}
                />
              )}
            </div>
            <div className={cn("pb-5", active && "pt-0.5")}>
              <p
                className={cn(
                  "text-sm font-semibold",
                  done ? "text-slate-900" : "text-slate-400"
                )}
              >
                {LABELS[step]}
              </p>
              {active && (
                <p className="text-xs text-emerald-700">Live · updating in real time</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

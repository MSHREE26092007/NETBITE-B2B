// Both dashboards must advance the same state once, even on simultaneous clicks.
export const nextStatus = {
  new: "accepted",
  accepted: "preparing",
  preparing: "ready",
  ready: "picked_up",
  picked_up: "delivered",
  delivered: null,
} as const;

export type KitchenStatus = keyof typeof nextStatus;

export function previousStatus(target: string) {
  return (Object.keys(nextStatus) as KitchenStatus[]).find((s) => nextStatus[s] === target);
}

export function paymentLabel(method?: string | null, status?: string | null) {
  const label = method === "cod" ? "Cash on delivery"
    : method === "upi_delivery" ? "UPI on delivery" : method === "razorpay" ? "Razorpay" : "Payment";
  return [label, status ?? "unconfirmed"].join(" · ");
}

// Skip background polling, catch up immediately after returning or reconnecting.
export function refreshWhileVisible(refresh: () => void, period: number) {
  const visible = () => {
    if (!document.hidden && navigator.onLine !== false) refresh();
  };
  const timer = window.setInterval(visible, period);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("online", visible);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("online", visible);
  };
}

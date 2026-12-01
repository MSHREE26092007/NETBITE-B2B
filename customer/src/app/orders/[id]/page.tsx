import { Suspense } from "react";
import { OrderTrackingClient } from "./order-tracking-client";

export default function OrderTrackingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-48 animate-pulse rounded-2xl bg-slate-200/70" />}
    >
      <OrderTrackingInner params={params} />
    </Suspense>
  );
}

async function OrderTrackingInner({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderTrackingClient id={id} />;
}

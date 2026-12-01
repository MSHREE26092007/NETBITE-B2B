import { Suspense } from "react";
import { RestaurantClient } from "./restaurant-client";

export default function RestaurantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />}
    >
      <RestaurantInner params={params} />
    </Suspense>
  );
}

async function RestaurantInner({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RestaurantClient id={id} />;
}

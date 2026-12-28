"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CartDrawer } from "@/components/CartDrawer";
import { buildDeliveryOrder } from "@/lib/delivery-order";
import { useCreateNetBiteOrder, useNetBiteRestaurants } from "@/lib/supabase/netbite-hooks";
import { useCart } from "@/store/cart";
import { useLocationStore } from "@/store/location";
import type { ChennaiZone } from "@/lib/netbite-data";

// Full-menu checkout uses the same validated on-delivery path as the homepage.
export default function DeliveryCart() {
  const cart = useCart();
  const router = useRouter();
  const location = useLocationStore(s => s.location);
  const { restaurants, loading } = useNetBiteRestaurants();
  const { submitOrder } = useCreateNetBiteOrder();
  const restaurant = restaurants.find(r => r.id === cart.restaurantId);
  const lines = restaurant ? cart.items.flatMap(entry => {
    const item = restaurant.items.find(m => m.id === entry.menu_item_id);
    return item ? [{ item, restaurant, quantity: entry.quantity }] : [];
  }) : [];
  const zone: ChennaiZone = {
    id: "custom", label: location.area, landmark: location.label,
    lat: location.lat, lng: location.lng, isDetected: location.isCurrentLocation,
  };
  if (loading) return <p role="status">Checking menu availability…</p>;
  if (!lines.length || lines.length !== cart.items.length) {
    return (
      <div className="space-y-4">
        <p>{cart.items.length ? "A dish or kitchen is unavailable. Review your cart before ordering." : "Your cart is empty."}</p>
        {cart.items.length > 0 && <button onClick={cart.clear} className="mr-4 underline">Clear cart</button>}
        <Link href={restaurant ? `/restaurant/${restaurant.id}` : "/"} className="font-semibold underline">Browse menu</Link>
      </div>
    );
  }
  return (
    <CartDrawer
      open
      onClose={() => router.push(`/restaurant/${cart.restaurantId}`)}
      cartLines={lines}
      selectedZone={zone}
      onSetQty={cart.setQty}
      onClear={cart.clear}
      onPlaceOrder={async customer => {
        const order = await submitOrder(buildDeliveryOrder(lines, zone, customer), {
          ...customer, lat: zone.lat, lng: zone.lng,
        });
        cart.clear();
        router.replace(`/orders/${order.id}`);
      }}
    />
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CartDrawer } from "@/components/CartDrawer";
import { buildDeliveryOrder } from "@/lib/delivery-order";
import { useCreateNetBiteOrder, useNetBiteRestaurants } from "@/lib/supabase/netbite-hooks";
import { useCart } from "@/store/cart";
import { useSelectedZone } from "@/store/delivery-zone";
import { useStorefrontCart } from "@/store/storefront-cart";

// Full-menu checkout uses the same validated on-delivery path as the homepage.
export default function DeliveryCart() {
  const cart = useCart();
  const router = useRouter();
  const zone = useSelectedZone();
  const { restaurants, loading } = useNetBiteRestaurants();
  const { submitOrder } = useCreateNetBiteOrder();
  const { cartLines, checkoutIssue, handleAddItem } = useStorefrontCart(restaurants, loading);
  if (!cartLines.length) {
    return (
      <div className="space-y-4">
        <p>Your cart is empty.</p>
        <Link href={cart.restaurantId ? `/restaurant/${cart.restaurantId}` : "/"} className="font-semibold underline">Browse menu</Link>
      </div>
    );
  }
  return (
    <CartDrawer
      open
      onClose={() => router.push(`/restaurant/${cart.restaurantId}`)}
      cartLines={cartLines}
      checkoutIssue={checkoutIssue}
      onAddSide={handleAddItem}
      selectedZone={zone}
      onSetQty={cart.setQty}
      onClear={cart.clear}
      onPlaceOrder={async customer => {
        const order = await submitOrder(buildDeliveryOrder(cartLines, zone, customer), {
          ...customer, lat: zone.lat, lng: zone.lng,
        });
        cart.clear();
        router.replace(`/orders/${order.id}`);
      }}
    />
  );
}

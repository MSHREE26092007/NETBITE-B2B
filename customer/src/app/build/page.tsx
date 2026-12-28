"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CartDrawer, type CheckoutCustomerDetails } from "@/components/CartDrawer";
import { Navbar } from "@/components/Navbar";
import { SnackBuilderSection } from "@/components/SnackBuilderSection";
import { buildDeliveryOrder } from "@/lib/delivery-order";
import type { NetBiteOrder } from "@/lib/netbite-data";
import { useStorefrontCart } from "@/store/storefront-cart";
import { useCreateNetBiteOrder, useNetBiteRestaurants } from "@/lib/supabase/netbite-hooks";
import { useNetBiteLocation } from "@/lib/use-netbite-location";

const OrderTracker2D = dynamic(() => import("@/components/OrderTracker2D").then((m) => m.OrderTracker2D));

export default function BuildSnackPage() {
  const { restaurants, loading: loadingRestaurants } = useNetBiteRestaurants();
  const { submitOrder } = useCreateNetBiteOrder();
  const {
    selectedZone,
    detecting: detectingLocation,
    feedback: locationFeedback,
    detectCurrentLocation,
    selectPresetZone,
    selectSearchedPlace,
    searchLocations,
  } = useNetBiteLocation();

  const {
    cartLines, cartCount, checkoutIssue, handleAddItem, handleAddConfiguredSnack,
    handleSetQty, clearCart,
  } = useStorefrontCart(restaurants, loadingRestaurants);
  const [cartOpen, setCartOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState<NetBiteOrder | null>(null);

  const openCart = useCallback(() => setCartOpen(true), []);

  const handlePlaceOrder = useCallback(
    async (customer: CheckoutCustomerDetails) => {
      if (cartLines.length === 0) return;
      const draftOrder = buildDeliveryOrder(cartLines, selectedZone, customer);
      const persisted = await submitOrder(draftOrder, {
        ...customer,
        lat: selectedZone.lat,
        lng: selectedZone.lng,
      });
      setCartOpen(false);
      clearCart();
      setActiveOrder(persisted);
    },
    [cartLines, selectedZone, submitOrder, clearCart]
  );

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-white">
      <Navbar
        selectedZone={selectedZone}
        detectingLocation={detectingLocation}
        locationFeedback={locationFeedback}
        onDetectCurrentLocation={detectCurrentLocation}
        onSelectPresetZone={selectPresetZone}
        onSelectSearchedPlace={selectSearchedPlace}
        onSearchLocations={searchLocations}
        cartCount={cartCount}
        onOpenCart={openCart}
      />

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#262626] bg-[#161616] px-3.5 py-1.5 text-xs font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to NetBite Home
        </Link>
      </div>

      <SnackBuilderSection
        onAddConfiguredSnack={handleAddConfiguredSnack}
        onOpenCart={openCart}
      />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cartLines={cartLines}
        selectedZone={selectedZone}
        onSetQty={handleSetQty}
        onAddSide={handleAddItem}
        checkoutIssue={checkoutIssue}
        onClear={clearCart}
        onPlaceOrder={handlePlaceOrder}
      />

      {activeOrder && <OrderTracker2D
        order={activeOrder}
        onClose={() => setActiveOrder(null)}
        onOrderChanged={setActiveOrder}
      />}
    </div>
  );
}

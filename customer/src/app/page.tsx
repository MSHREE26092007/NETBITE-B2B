"use client";

import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useState } from "react";
import Link from "next/link";
import { CartDrawer, type CheckoutCustomerDetails } from "@/components/CartDrawer";
import { HeroReceiptFlow } from "@/components/HeroReceiptFlow";
import { HowItWorks2D } from "@/components/HowItWorks2D";
import { Navbar } from "@/components/Navbar";
import { type CartLine, RestaurantGrid } from "@/components/RestaurantGrid";
import { SavingsSlider } from "@/components/SavingsSlider";
import { SnackBuilderSection } from "@/components/SnackBuilderSection";
import { WhyOrderDirect } from "@/components/WhyOrderDirect";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import { buildDeliveryOrder } from "@/lib/delivery-order";
import {
  type NetBiteMenuItem,
  type NetBiteOrder,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import {
  appendConfiguredItemsToCart,
} from "@/lib/snack-builder-data";
import {
  useCreateNetBiteOrder,
  useNetBiteRestaurants,
} from "@/lib/supabase/netbite-hooks";
import { useNetBiteLocation } from "@/lib/use-netbite-location";

const OrderTracker2D = dynamic(() => import("@/components/OrderTracker2D").then((m) => m.OrderTracker2D));
const GeminiCravingAssistant = dynamic(() => import("@/components/GeminiCravingAssistant").then((m) => m.GeminiCravingAssistant));

export default function HomePage() {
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

  const [craving, setCraving] = useState("");
  const deferredCraving = useDeferredValue(craving);
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [geminiOpen, setGeminiOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState<NetBiteOrder | null>(null);
  const { registerStorefrontBridge } = useVoiceAgent();

  const openCart = useCallback(() => setCartOpen(true), []);
  const cartCount = cartLines.reduce((sum, l) => sum + l.quantity, 0);

  const handleAddItem = useCallback(
    (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => {
      setCartLines((prev) => {
        if (prev.length > 0 && prev[0].restaurant.id !== restaurant.id) {
          return [{ restaurant, item, quantity: 1 }];
        }
        const idx = prev.findIndex((l) => l.item.id === item.id);
        if (idx >= 0) {
          return prev.map((l, i) =>
            i === idx ? { ...l, quantity: l.quantity + 1 } : l
          );
        }
        return [...prev, { restaurant, item, quantity: 1 }];
      });
    },
    []
  );

  const handleAddConfiguredSnack = useCallback(
    (restaurant: NetBiteRestaurant, items: NetBiteMenuItem[]) => {
      setCartLines((prev) =>
        appendConfiguredItemsToCart(prev, restaurant, items)
      );
    },
    []
  );

  const handleSetQty = useCallback((itemId: string, qty: number) => {
    setCartLines((prev) => {
      if (qty <= 0) return prev.filter((l) => l.item.id !== itemId);
      return prev.map((l) => (l.item.id === itemId ? { ...l, quantity: qty } : l));
    });
  }, []);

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
      setCartLines([]);
      setActiveOrder(persisted);
    },
    [cartLines, selectedZone, submitOrder]
  );

  function scrollToExplore() {
    const el = document.getElementById("explore");
    el?.scrollIntoView();
  }

  useEffect(() => {
    const cartSummary =
      cartLines.length > 0
        ? `${cartCount} item(s) from ${cartLines[0].restaurant.name}`
        : "";
    registerStorefrontBridge({
      restaurants,
      selectedZone,
      cartSummary,
      onAddItem: handleAddItem,
      onApplySearch: (q) => {
        setCraving(q);
        scrollToExplore();
      },
      onOpenCart: () => setCartOpen(true),
    });
    return () => registerStorefrontBridge(null);
  }, [
    cartCount,
    cartLines,
    handleAddItem,
    registerStorefrontBridge,
    restaurants,
    selectedZone,
  ]);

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

      <main>
        <HeroReceiptFlow
          craving={craving}
          onCravingChange={setCraving}
          onExploreClick={scrollToExplore}
          onOpenGemini={() => setGeminiOpen(true)}
          zoneLabel={selectedZone.label}
          isDetectedLocation={Boolean(selectedZone.isDetected)}
          detectingLocation={detectingLocation}
          locationFeedback={locationFeedback}
          onDetectLocation={() => {
            void detectCurrentLocation();
          }}
        />

        <SnackBuilderSection
          onAddConfiguredSnack={handleAddConfiguredSnack}
          onOpenCart={openCart}
        />

        <SavingsSlider />

        <HowItWorks2D />

        <WhyOrderDirect />

        <RestaurantGrid
          restaurants={restaurants}
          loading={loadingRestaurants}
          selectedZone={selectedZone}
          detectingLocation={detectingLocation}
          locationFeedback={locationFeedback}
          onDetectLocation={() => {
            void detectCurrentLocation();
          }}
          craving={deferredCraving}
          onCravingChange={setCraving}
          cartLines={cartLines}
          onAddItem={handleAddItem}
          onSetQty={handleSetQty}
          onOpenCart={openCart}
        />
      </main>

      <footer className="border-t border-[#262626] bg-[#0D0D0D] py-8 text-center font-mono text-xs text-[#A1A1AA]">
        <p>
          NetBite Chennai · Exact Offline Counter Menus + Flat ₹15 Platform Fee · No Markup. No Tip.
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-4">
          <Link href="/build" className="text-[#FF5A1F] hover:underline">
            Build Breakfast, Meals, Lunch, Dinner &amp; Snacks
          </Link>
          <Link href="/orders" className="text-[#B8FF3B] hover:underline">
            Order History &amp; Invoices
          </Link>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cartLines={cartLines}
        selectedZone={selectedZone}
        onSetQty={handleSetQty}
        onAddSide={handleAddItem}
        onClear={() => setCartLines([])}
        onPlaceOrder={handlePlaceOrder}
      />

      {activeOrder && <OrderTracker2D
        order={activeOrder}
        onClose={() => setActiveOrder(null)}
        onOrderChanged={setActiveOrder}
      />}

      {geminiOpen && <GeminiCravingAssistant
        open={geminiOpen}
        onClose={() => setGeminiOpen(false)}
        restaurants={restaurants}
        selectedZone={selectedZone}
        onAddItem={handleAddItem}
        onApplySearch={(q) => {
          setCraving(q);
          scrollToExplore();
        }}
      />}
    </div>
  );
}

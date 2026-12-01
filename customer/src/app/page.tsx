"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CartDrawer, type CheckoutCustomerDetails } from "@/components/CartDrawer";
import { GeminiCravingAssistant } from "@/components/GeminiCravingAssistant";
import { HeroReceiptFlow } from "@/components/HeroReceiptFlow";
import { HowItWorks2D } from "@/components/HowItWorks2D";
import { Navbar } from "@/components/Navbar";
import { OrderTracker2D } from "@/components/OrderTracker2D";
import { type CartLine, RestaurantGrid } from "@/components/RestaurantGrid";
import { SavingsSlider } from "@/components/SavingsSlider";
import { SnackBuilderSection } from "@/components/SnackBuilderSection";
import { WhyOrderDirect } from "@/components/WhyOrderDirect";
import { useVoiceAgent } from "@/components/VoiceAgentProvider";
import {
  calcCourierFee,
  calcZoneDistanceKm,
  NETBITE_FLAT_PLATFORM_FEE,
  type NetBiteMenuItem,
  type NetBiteOrder,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";
import {
  appendConfiguredItemsToCart,
  appendWaitItemToOrder,
} from "@/lib/snack-builder-data";
import { saveOrderToCustomerHistory } from "@/lib/supabase";
import {
  useCreateNetBiteOrder,
  useNetBiteRestaurants,
} from "@/lib/supabase/netbite-hooks";
import { useNetBiteLocation } from "@/lib/use-netbite-location";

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
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [geminiOpen, setGeminiOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState<NetBiteOrder | null>(null);
  const { registerStorefrontBridge } = useVoiceAgent();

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
      const rest = cartLines[0].restaurant;
      const itemTotal = cartLines.reduce(
        (s, l) => s + l.item.offline_price * l.quantity,
        0
      );
      const otherItemTotal = cartLines.reduce(
        (s, l) => s + l.item.other_app_price * l.quantity,
        0
      );
      const qtyTotal = cartLines.reduce((s, l) => s + l.quantity, 0);
      const distKm = calcZoneDistanceKm(
        selectedZone.lat,
        selectedZone.lng,
        rest.lat,
        rest.lng
      );
      const deliveryFee = calcCourierFee(distKm);
      const grandTotal = itemTotal + NETBITE_FLAT_PLATFORM_FEE + deliveryFee;
      const otherAppsTotal = otherItemTotal + qtyTotal * 12 + 45 + deliveryFee;

      const knownAreaMatch = [
        "Sholinganallur",
        "Thoraipakkam",
        "Perungudi",
        "Kelambakkam",
        "Vandalur",
        "Velachery",
        "Adyar",
        "Guindy",
        "OMR",
      ].find((area) =>
        customer.deliveryAddress.toLowerCase().includes(area.toLowerCase())
      );
      const parsedTail = customer.deliveryAddress
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.toLowerCase() !== "chennai")
        .pop();
      const dropLabel = knownAreaMatch ?? parsedTail ?? selectedZone.label;

      const draftOrder: NetBiteOrder = {
        id: `NB-${Math.floor(1000 + Math.random() * 9000)}`,
        user_id: null,
        restaurant_id: rest.id,
        restaurant_name: rest.name,
        zone_label: dropLabel,
        customer_name: customer.name,
        customer_phone: customer.phone,
        delivery_address: customer.deliveryAddress,
        payment_method: customer.paymentMethod,
        items: cartLines.map((l) => ({
          menu_item_id: l.item.id,
          name: l.item.name,
          offline_price: l.item.offline_price,
          other_app_price: l.item.other_app_price,
          quantity: l.quantity,
          is_veg: l.item.is_veg,
        })),
        item_total: itemTotal,
        platform_fee: 15,
        markup_fee: 0,
        tip_fee: 0,
        delivery_fee: deliveryFee,
        grand_total: grandTotal,
        other_apps_total: otherAppsTotal,
        savings: Math.max(0, otherAppsTotal - grandTotal),
        status: "ORDER_CONFIRMED",
        live_status: "new",
        created_at: new Date().toISOString(),
      };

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

  const handleAddWaitItemToOrder = useCallback(
    (item: {
      menu_item_id: string;
      name: string;
      offline_price: number;
      other_app_price: number;
      is_veg: boolean;
    }) => {
      setActiveOrder((prev) => {
        if (!prev) return prev;
        const updated = appendWaitItemToOrder(prev, item);
        saveOrderToCustomerHistory(updated);
        return updated;
      });
    },
    []
  );

  function scrollToExplore() {
    const el = document.getElementById("explore");
    if (el) el.scrollIntoView({ behavior: "smooth" });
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
        onOpenCart={() => setCartOpen(true)}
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
          onOpenCart={() => setCartOpen(true)}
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
          craving={craving}
          onCravingChange={setCraving}
          cartLines={cartLines}
          onAddItem={handleAddItem}
          onSetQty={handleSetQty}
          onOpenCart={() => setCartOpen(true)}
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

      <OrderTracker2D
        order={activeOrder}
        onClose={() => setActiveOrder(null)}
        onAddOrderItem={handleAddWaitItemToOrder}
      />

      <GeminiCravingAssistant
        open={geminiOpen}
        onClose={() => setGeminiOpen(false)}
        restaurants={restaurants}
        selectedZone={selectedZone}
        onAddItem={handleAddItem}
        onApplySearch={(q) => {
          setCraving(q);
          scrollToExplore();
        }}
      />
    </div>
  );
}

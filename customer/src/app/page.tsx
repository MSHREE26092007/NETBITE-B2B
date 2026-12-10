"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CartDrawer, type CheckoutCustomerDetails } from "@/components/CartDrawer";
import { GeminiCravingAssistant } from "@/components/GeminiCravingAssistant";
import { HeroReceiptFlow } from "@/components/HeroReceiptFlow";
import { HowItWorks2D } from "@/components/HowItWorks2D";
import { Navbar } from "@/components/Navbar";
import { OrderTracker2D } from "@/components/OrderTracker2D";
import { RestaurantGrid } from "@/components/RestaurantGrid";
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
import { appendWaitItemToOrder, cancelNetBiteOrder } from "@/lib/snack-builder-data";
import { saveOrderToCustomerHistory } from "@/lib/supabase";
import {
  useCreateNetBiteOrder,
  useNetBiteRestaurants,
} from "@/lib/supabase/netbite-hooks";
import { useNetBiteLocation } from "@/lib/use-netbite-location";
import { selectStorefrontCartLines, useCart } from "@/store/cart";
import { buildPlateSummarySnapshot, usePlateStore } from "@/store/plate";

export default function HomePage() {
  const { restaurants, loading: loadingRestaurants } = useNetBiteRestaurants();
  const { submitOrder, syncWaitItem, cancelActiveOrder } = useCreateNetBiteOrder();
  const {
    selectedZone,
    detecting: detectingLocation,
    feedback: locationFeedback,
    lastProbe: lastLocationProbe,
    detectCurrentLocation,
    pickMapCoordinates,
    selectPresetZone,
    selectSearchedPlace,
    searchLocations,
  } = useNetBiteLocation();

  const restaurantId = useCart((s) => s.restaurantId);
  const restaurantName = useCart((s) => s.restaurantName);
  const restaurantLat = useCart((s) => s.restaurantLat);
  const restaurantLng = useCart((s) => s.restaurantLng);
  const prepMins = useCart((s) => s.prepMins);
  const restaurantMeta = useCart((s) => s.restaurantMeta);
  const cartItems = useCart((s) => s.items);
  const addStorefrontItem = useCart((s) => s.addStorefrontItem);
  const addConfiguredCartItems = useCart((s) => s.addConfiguredItems);
  const setCartQty = useCart((s) => s.setQty);
  const clearCart = useCart((s) => s.clear);

  const cartLines = useMemo(
    () =>
      selectStorefrontCartLines({
        restaurantId,
        restaurantName,
        restaurantLat,
        restaurantLng,
        prepMins,
        restaurantMeta,
        items: cartItems,
      }),
    [
      restaurantId,
      restaurantName,
      restaurantLat,
      restaurantLng,
      prepMins,
      restaurantMeta,
      cartItems,
    ]
  );

  const activeMeal = usePlateStore((s) => s.activeMeal);
  const dietMode = usePlateStore((s) => s.dietMode);
  const plateDraft = usePlateStore((s) => s.drafts[activeMeal]);

  const [craving, setCraving] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [geminiOpen, setGeminiOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState<NetBiteOrder | null>(null);
  const { registerStorefrontBridge } = useVoiceAgent();

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const url = new URL(window.location.href);
    if (url.searchParams.get("open_cart") === "1") {
      url.searchParams.delete("open_cart");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      queueMicrotask(() => {
        if (!cancelled) setCartOpen(true);
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const cartCount = cartLines.reduce((sum, l) => sum + l.quantity, 0);

  const handleAddItem = useCallback(
    (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => {
      addStorefrontItem(restaurant, item, 1);
    },
    [addStorefrontItem]
  );

  const handleAddConfiguredSnack = useCallback(
    (restaurant: NetBiteRestaurant, items: NetBiteMenuItem[]) => {
      addConfiguredCartItems(restaurant, items);
    },
    [addConfiguredCartItems]
  );

  const handleSetQty = useCallback(
    (itemId: string, qty: number) => {
      setCartQty(itemId, qty);
    },
    [setCartQty]
  );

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
        payment_status: "pending",
        prep_mode: customer.prepMode,
        prep_mins: customer.prepMins,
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
      clearCart();
      setActiveOrder(persisted);
    },
    [cartLines, clearCart, selectedZone, submitOrder]
  );

  const handleAddWaitItemToOrder = useCallback(
    async (item: {
      menu_item_id: string;
      name: string;
      offline_price: number;
      other_app_price: number;
      is_veg: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!activeOrder) return { ok: false, error: "No active order." };
      const previous = activeOrder;
      const updated = appendWaitItemToOrder(activeOrder, item);
      saveOrderToCustomerHistory(updated);
      setActiveOrder(updated);
      const res = await syncWaitItem(activeOrder.id, item.menu_item_id);
      if (!res.ok) {
        saveOrderToCustomerHistory(previous);
        setActiveOrder(previous);
      }
      return res;
    },
    [activeOrder, syncWaitItem]
  );

  const handleCancelActiveOrder = useCallback(
    async (reason?: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeOrder) return { ok: false, error: "No active order." };
      try {
        await cancelActiveOrder(activeOrder.id, reason);
        const cancelledOrder = cancelNetBiteOrder(activeOrder, reason);
        saveOrderToCustomerHistory(cancelledOrder);
        setActiveOrder(cancelledOrder);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Unable to cancel order within cooling window.",
        };
      }
    },
    [activeOrder, cancelActiveOrder]
  );

  const handleSwitchActiveOrderPrepMode = useCallback(
    (nextMode: "instant" | "standard") => {
      if (!activeOrder) return;
      const updated: NetBiteOrder = {
        ...activeOrder,
        prep_mode: nextMode,
        prep_mins: nextMode === "instant" ? 0 : 5,
      };
      saveOrderToCustomerHistory(updated);
      setActiveOrder(updated);
    },
    [activeOrder]
  );

  function scrollToExplore() {
    const el = document.getElementById("explore");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }

  useEffect(() => {
    const cartSummary =
      cartLines.length > 0
        ? `${cartCount} item(s) from ${cartLines[0].restaurant.name}: ${cartLines
            .map((l) => `${l.quantity}x ${l.item.name} (Rs ${l.item.offline_price})`)
            .join(", ")}`
        : "";
    const plateSnap = buildPlateSummarySnapshot({
      mealId: activeMeal,
      dietMode,
      draft: plateDraft,
    });
    const plateSummary = `${plateSnap.mealLabel} plate: ${plateSnap.baseDishLabel} (${plateSnap.sizeLabel}), added dishes on leaf: ${
      plateSnap.addons.map((a) => a.name).join(", ") || "none"
    }, total Rs ${plateSnap.totalWithAddons} (${
      plateSnap.isCooked ? "cooked" : "draft"
    })`;

    registerStorefrontBridge({
      restaurants,
      selectedZone,
      cartSummary,
      plateSummary,
      activeOrder,
      onAddItem: handleAddItem,
      onApplySearch: (q) => {
        setCraving(q);
        scrollToExplore();
      },
      onOpenCart: () => setCartOpen(true),
      onUpdateActiveOrder: (next) => {
        saveOrderToCustomerHistory(next);
        setActiveOrder(next);
      },
    });
    return () => registerStorefrontBridge(null);
  }, [
    activeMeal,
    activeOrder,
    cartCount,
    cartLines,
    dietMode,
    handleAddItem,
    plateDraft,
    registerStorefrontBridge,
    restaurants,
    selectedZone,
  ]);

  const activeOrderKitchenMenu = useMemo(() => {
    if (!activeOrder) return [];
    const found = restaurants.find((r) => r.id === activeOrder.restaurant_id);
    return found?.items ?? [];
  }, [activeOrder, restaurants]);

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-white">
      <Navbar
        selectedZone={selectedZone}
        detectingLocation={detectingLocation}
        locationFeedback={locationFeedback}
        lastLocationProbe={lastLocationProbe}
        onDetectCurrentLocation={detectCurrentLocation}
        onPickMapCoords={pickMapCoordinates}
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
          detectionMethod={selectedZone.detectionMethod}
          accuracyMeters={selectedZone.accuracyMeters}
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
        onClear={clearCart}
        onPlaceOrder={handlePlaceOrder}
      />

      <OrderTracker2D
        order={activeOrder}
        extraMenuItems={activeOrderKitchenMenu}
        onClose={() => setActiveOrder(null)}
        onAddOrderItem={handleAddWaitItemToOrder}
        onCancelOrder={handleCancelActiveOrder}
        onSwitchPrepMode={handleSwitchActiveOrderPrepMode}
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

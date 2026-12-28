"use client";

import Image from "next/image";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bike,
  Clock,
  Leaf,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Star,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  calcCourierFee,
  calcZoneDistanceKm,
  NETBITE_CATEGORIES,
  type ChennaiZone,
  type NetBiteCategory,
  type NetBiteMenuItem,
  type NetBiteRestaurant,
} from "@/lib/netbite-data";

import type { LocationFeedback } from "@/lib/use-netbite-location";

export interface CartLine {
  item: NetBiteMenuItem;
  restaurant: NetBiteRestaurant;
  quantity: number;
}

interface RestaurantGridProps {
  restaurants: NetBiteRestaurant[];
  loading?: boolean;
  selectedZone: ChennaiZone;
  detectingLocation?: boolean;
  locationFeedback?: LocationFeedback | null;
  onDetectLocation?: () => void;
  craving: string;
  onCravingChange: (v: string) => void;
  cartLines: CartLine[];
  onAddItem: (restaurant: NetBiteRestaurant, item: NetBiteMenuItem) => void;
  onSetQty: (itemId: string, qty: number) => void;
  onOpenCart?: () => void;
}

export function RestaurantGrid({
  restaurants,
  loading = false,
  selectedZone,
  detectingLocation,
  locationFeedback,
  onDetectLocation,
  craving,
  onCravingChange,
  cartLines,
  onAddItem,
  onSetQty,
  onOpenCart,
}: RestaurantGridProps) {
  const [category, setCategory] = useState<NetBiteCategory>("All");
  const [vegOnly, setVegOnly] = useState(false);
  const [selectedRestaurant, setActiveRestaurant] =
    useState<NetBiteRestaurant | null>(null);

  const activeRestaurant = restaurants.find(r => r.id === selectedRestaurant?.id);
  const filtered = useMemo(() => {
    const q = craving.trim().toLowerCase();
    return restaurants
      .filter((r) => {
        if (category !== "All" && r.category !== category) return false;
        if (vegOnly && !r.is_veg_only) return false;
        if (q) {
          const hay = [
            r.name,
            r.category,
            r.zone,
            ...r.cuisines,
            ...r.items.map((i) => i.name),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((r) => ({
        restaurant: r,
        distKm: calcZoneDistanceKm(
          selectedZone.lat,
          selectedZone.lng,
          r.lat,
          r.lng
        ),
      }))
      .sort((a, b) => a.distKm - b.distKm);
  }, [restaurants, category, vegOnly, craving, selectedZone]);

  function getQty(itemId: string) {
    return cartLines.find((l) => l.item.id === itemId)?.quantity ?? 0;
  }

  return (
    <section
      id="explore"
      className="border-b border-[#262626] bg-[#0D0D0D] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#FF5A1F]">
              Chennai Verified Kitchens · Sorted by Proximity
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Menu-rate food near {selectedZone.label}
            </h2>
            <p className="mt-1.5 font-mono text-xs text-[#A1A1AA]">
              {selectedZone.isDetected
                ? `${selectedZone.landmark} (${selectedZone.lat.toFixed(4)}° N, ${selectedZone.lng.toFixed(4)}° E)`
                : selectedZone.landmark}
            </p>
            {locationFeedback && (
              <p
                className={`mt-1.5 inline-block rounded-lg border px-2.5 py-1 text-xs ${
                  locationFeedback.type === "gps"
                    ? "border-[#B8FF3B]/30 bg-[#B8FF3B]/10 text-[#B8FF3B]"
                    : "border-[#FF5A1F]/40 bg-[#FF5A1F]/10 text-[#FF5A1F]"
                }`}
              >
                {locationFeedback.message}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onDetectLocation && (
              <button
                type="button"
                onClick={onDetectLocation}
                disabled={detectingLocation}
                className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  selectedZone.isDetected && selectedZone.detectionMethod === "gps"
                    ? "border-[#B8FF3B]/60 bg-[#B8FF3B]/15 text-[#B8FF3B]"
                    : "border-[#262626] bg-[#161616] text-[#B8FF3B] hover:border-[#B8FF3B]"
                }`}
              >
                <LocateFixed
                  className={`h-3.5 w-3.5 ${detectingLocation ? "animate-spin" : ""}`}
                />
                {detectingLocation
                  ? "Detecting GPS…"
                  : selectedZone.isDetected
                    ? "Refresh Current Location"
                    : "Use Current Location"}
              </button>
            )}

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                vegOnly
                  ? "border-[#B8FF3B] bg-[#B8FF3B] text-[#0D0D0D]"
                  : "border-[#262626] bg-[#161616] text-white hover:border-white/30"
              }`}
            >
              <Leaf className="h-3.5 w-3.5" />
              Pure Veg Only
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="mb-8 flex gap-2 overflow-x-auto pb-2">
          {NETBITE_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-[#B8FF3B] text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)]"
                    : "border border-[#262626] bg-[#161616] text-[#A1A1AA] hover:border-white/30 hover:text-white"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Eatery Cards / Loading / Empty State */}
        {loading ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-80 animate-pulse rounded-3xl border border-[#262626] bg-[#161616]"
              />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#262626] bg-[#161616] p-10 text-center sm:p-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8FF3B]/35 bg-[#B8FF3B]/10 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#B8FF3B]">
              0% Markup · Direct Chennai Dining
            </span>
            <h3 className="mt-4 text-2xl font-bold text-white">
              No Shops Live in {selectedZone.label} Yet
            </h3>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#A1A1AA]">
              Partnered Chennai eateries will appear here automatically at exact
              dine-in counter prices as soon as they go live. Try switching zones
              or refreshing GPS.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {onDetectLocation && (
                <button
                  type="button"
                  onClick={onDetectLocation}
                  disabled={detectingLocation}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-5 py-3 text-xs font-bold text-[#0D0D0D] shadow-[0_0_24px_rgba(184,255,59,0.28)] transition hover:brightness-105 disabled:opacity-60"
                >
                  <LocateFixed className="h-4 w-4" />
                  {detectingLocation ? "Detecting GPS…" : "Detect Current GPS"}
                </button>
              )}
              {(category !== "All" || vegOnly) && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory("All");
                    setVegOnly(false);
                    onCravingChange("");
                  }}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-5 py-3 text-xs font-bold text-white transition hover:border-[#B8FF3B]"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#262626] bg-[#161616] p-10 text-center">
            <p className="text-base font-bold text-white">
              No matching Chennai eateries found.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory("All");
                setVegOnly(false);
                onCravingChange("");
              }}
              className="mt-3 rounded-full bg-[#B8FF3B] px-4 py-2 text-xs font-bold text-[#0D0D0D]"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map(({ restaurant: r, distKm }, idx) => {
              const bestItem = r.items[0];
              const courierFee = calcCourierFee(distKm);
              const prices = r.items.map((it) => it.offline_price);
              const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
              const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
              return (
                <motion.article
                  key={r.id}
                  initial={false}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.25, delay: idx * 0.04 }}
                  className="group flex flex-col overflow-hidden rounded-3xl border border-[#262626] bg-[#161616] transition hover:border-[#B8FF3B]/60"
                >
                  {/* Cover image */}
                  <div
                    onClick={() => setActiveRestaurant(r)}
                    className="relative h-48 cursor-pointer overflow-hidden"
                  >
                    <Image width={440} height={192}
                      src={r.cover_image}
                      alt={r.name}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          "linear-gradient(to top, rgba(13,13,13,0.95) 0%, rgba(13,13,13,0.35) 55%, rgba(13,13,13,0.2) 100%)",
                      }}
                    />

                    <div className="absolute left-3.5 right-3.5 top-3.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FF3B] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#0D0D0D]">
                        <BadgeCheck className="h-3 w-3" />
                        100% Menu Price Verified
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#0D0D0D]/85 px-2.5 py-1 font-mono text-xs font-bold text-white backdrop-blur-sm">
                        {r.rating.toFixed(1)}
                        <Star className="h-3 w-3 fill-[#FF5A1F] text-[#FF5A1F]" />
                      </span>
                    </div>

                    <div className="absolute bottom-3 left-3.5 right-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-md bg-[#FF5A1F] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          {r.category}
                        </span>
                        {minPrice > 0 && (
                          <span className="inline-block rounded-md border border-[#262626] bg-[#0D0D0D]/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B8FF3B]">
                            ₹{minPrice}–₹{maxPrice}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-xl font-bold leading-tight text-white">
                        {r.name}
                      </h3>
                    </div>
                  </div>

                  {/* Card body */}
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <p className="line-clamp-2 min-h-[2rem] text-xs leading-relaxed text-[#A1A1AA]">
                        {r.tagline}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#A1A1AA]">
                        <span className="inline-flex items-center gap-1 text-white">
                          <MapPin className="h-3.5 w-3.5 text-[#FF5A1F]" />
                          {r.zone} · {distKm} km
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#B8FF3B]" />
                          {r.prep_mins + Math.round(distKm * 2)} mins
                        </span>
                        <span className="inline-flex items-center gap-1 text-white">
                          <Bike className="h-3.5 w-3.5 text-[#B8FF3B]" />
                          ₹{courierFee} courier
                        </span>
                      </div>

                      {bestItem && (
                        <div className="mt-4 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-white">
                                {bestItem.name}
                              </p>
                              <div className="mt-0.5 flex items-center gap-2 font-mono text-xs">
                                <span className="font-bold text-[#B8FF3B]">
                                  ₹{bestItem.offline_price}
                                </span>
                                <span className="text-[#A1A1AA] line-through">
                                  ₹{bestItem.other_app_price}
                                </span>
                              </div>
                            </div>
                            {getQty(bestItem.id) === 0 ? (
                              <button
                                type="button"
                                onClick={() => onAddItem(r, bestItem)}
                                aria-label={`Add ${bestItem.name} to cart`}
                                className="shrink-0 rounded-xl bg-[#B8FF3B] px-3 py-1.5 font-mono text-xs font-bold text-[#0D0D0D] transition hover:brightness-110 active:scale-95"
                              >
                                + ADD
                              </button>
                            ) : (
                              <div className="flex shrink-0 items-center gap-2 rounded-xl border border-[#B8FF3B] bg-[#161616] px-2 py-1 font-mono text-xs font-bold text-[#B8FF3B]">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${bestItem.name}`}
                                  onClick={() =>
                                    onSetQty(
                                      bestItem.id,
                                      getQty(bestItem.id) - 1
                                    )
                                  }
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span>{getQty(bestItem.id)}</span>
                                <button
                                  type="button"
                                  disabled={getQty(bestItem.id) >= 20}
                                  aria-label={`Increase quantity of ${bestItem.name}`}
                                  onClick={() => onAddItem(r, bestItem)}
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveRestaurant(r)}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] py-2.5 text-xs font-bold text-white transition hover:border-[#B8FF3B] hover:text-[#B8FF3B]"
                    >
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      Open Full Counter Menu ({r.items.length} items)
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Menu Modal */}
      <AnimatePresence>
        {activeRestaurant && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setActiveRestaurant(null)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 40, opacity: 0, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={`${activeRestaurant?.name} menu`}
              className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-[#262626] bg-[#161616] shadow-2xl sm:rounded-3xl"
            >
              <div className="relative h-44 overflow-hidden">
                <Image width={672} height={176}
                  src={activeRestaurant.cover_image}
                  alt={activeRestaurant.name}
                  className="h-full w-full object-cover"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to top, #161616 5%, rgba(13,13,13,0.45) 100%)",
                  }}
                />
                <button
                  type="button"
                  onClick={() => setActiveRestaurant(null)}
                  aria-label="Close menu"
                  className="absolute right-4 top-4 rounded-full border border-[#262626] bg-[#0D0D0D]/90 p-2 text-white hover:border-[#B8FF3B]"
                >
                  <X className="h-4 w-4" />
                </button>
                <div className="absolute bottom-3 left-5 right-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FF3B] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#0D0D0D]">
                      <BadgeCheck className="h-3 w-3" /> 100% Menu Price Verified
                    </span>
                    <Link
                      href={`/restaurant/${activeRestaurant.id}`}
                      className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#0D0D0D]/90 px-2.5 py-1 text-[10px] font-bold text-[#B8FF3B] hover:border-[#B8FF3B]"
                    >
                      Dedicated Page
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>
                  <h3 className="mt-1.5 text-2xl font-bold text-white">
                    {activeRestaurant.name}
                  </h3>
                  <p className="text-xs text-[#A1A1AA]">
                    {activeRestaurant.address}
                  </p>
                  {(() => {
                    const modalDist = calcZoneDistanceKm(
                      selectedZone.lat,
                      selectedZone.lng,
                      activeRestaurant.lat,
                      activeRestaurant.lng
                    );
                    const modalCourier = calcCourierFee(modalDist);
                    return (
                      <p className="mt-1 font-mono text-[11px] font-semibold text-[#B8FF3B]">
                        {modalDist} km away · ₹{modalCourier} bike courier · ₹15 flat platform fee · ₹0 markup
                      </p>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-3 p-5">
                {activeRestaurant.items.map((item) => {
                  const qty = getQty(item.id);
                  const diff = item.other_app_price - item.offline_price;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-block h-3 w-3 shrink-0 rounded-sm border p-[1px] ${
                              item.is_veg
                                ? "border-[#B8FF3B]"
                                : "border-[#FF5A1F]"
                            }`}
                          >
                            <span
                              className={`block h-full w-full rounded-full ${
                                item.is_veg ? "bg-[#B8FF3B]" : "bg-[#FF5A1F]"
                              }`}
                            />
                          </span>
                          {item.is_bestseller && (
                            <span className="rounded bg-[#FF5A1F]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FF5A1F]">
                              Bestseller
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1 text-sm font-bold text-white">
                          {item.name}
                        </h4>
                        <p className="mt-0.5 text-xs text-[#A1A1AA]">
                          {item.description}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs">
                          <span className="text-base font-bold text-[#B8FF3B]">
                            ₹{item.offline_price}
                          </span>
                          <span className="text-[#A1A1AA] line-through">
                            Apps ₹{item.other_app_price}
                          </span>
                          <span className="rounded-full bg-[#B8FF3B]/15 px-2 py-0.5 text-[10px] font-bold text-[#B8FF3B]">
                            Save ₹{diff}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-center gap-2">
                        <Image width={80} height={64}
                          src={item.image_url}
                          alt={item.name}
                          className="h-16 w-20 rounded-xl border border-[#262626] object-cover"
                        />
                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => onAddItem(activeRestaurant, item)}
                            aria-label={`Add ${item.name} to cart`}
                            className="w-20 rounded-xl bg-[#B8FF3B] py-1.5 font-mono text-xs font-bold text-[#0D0D0D] transition hover:brightness-105"
                          >
                            + ADD
                          </button>
                        ) : (
                          <div className="flex w-20 items-center justify-between rounded-xl border border-[#B8FF3B] bg-[#161616] px-2 py-1 font-mono text-xs font-bold text-[#B8FF3B]">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() => onSetQty(item.id, qty - 1)}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span>{qty}</span>
                            <button
                              type="button"
                              disabled={qty >= 20}
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() => onAddItem(activeRestaurant, item)}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {cartLines.length > 0 && onOpenCart && (
                <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-[#262626] bg-[#161616]/95 px-5 py-3.5 backdrop-blur-md">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-white">
                      {cartLines.reduce((s, l) => s + l.quantity, 0)} item(s) · ₹
                      {cartLines.reduce(
                        (s, l) => s + l.item.offline_price * l.quantity,
                        0
                      )}{" "}
                      food total
                    </p>
                    <p className="truncate text-[11px] text-[#A1A1AA]">
                      {cartLines[0].restaurant.name} · Counter rates locked
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRestaurant(null);
                      onOpenCart();
                    }}
                    className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-[#B8FF3B] px-4 py-2.5 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.28)] transition hover:brightness-105"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    View Bag
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

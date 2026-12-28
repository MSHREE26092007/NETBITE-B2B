"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Leaf, Minus, Plus, Search, Star, Tag, X } from "lucide-react";
import { PriceCompare } from "@/components/price-compare";
import { Badge, Button } from "@/components/ui";
import type { MenuItem, Restaurant } from "@/lib/types";
import { useCart } from "@/store/cart";
import { formatINR } from "@/lib/utils";

export function RestaurantClient({ id }: { id: string }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuSearch, setMenuSearch] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [under149Only, setUnder149Only] = useState(false);
  const [activeCategory, setActiveCategory] = useState("All");

  const cart = useCart();
  const cartCount = useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));
  const cartTotal = useCart((s) =>
    s.items.reduce((n, i) => n + i.offline_price * i.quantity, 0)
  );

  useEffect(() => {
    fetch(`/api/restaurants/${id}`)
      .then((r) => r.json())
      .then((data) => {
        setRestaurant(data.restaurant ?? null);
        setMenu(data.menu ?? []);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const categories = useMemo(() => {
    const cats = new Set<string>();
    for (const item of menu) cats.add(item.category);
    return ["All", ...cats];
  }, [menu]);

  const grouped = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    const map = new Map<string, MenuItem[]>();
    for (const item of menu) {
      if (vegOnly && !item.is_veg) continue;
      if (under149Only && Number(item.offline_price) > 149) continue;
      if (activeCategory !== "All" && item.category !== activeCategory) continue;
      if (
        q &&
        !`${item.name} ${item.description ?? ""} ${item.category}`
          .toLowerCase()
          .includes(q)
      ) {
        continue;
      }
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return [...map.entries()];
  }, [menu, menuSearch, vegOnly, under149Only, activeCategory]);

  function qtyOf(menuItemId: string) {
    return cart.items.find((i) => i.menu_item_id === menuItemId)?.quantity ?? 0;
  }

  function add(item: MenuItem) {
    if (!restaurant?.is_open || !item.is_available) return;
    cart.setRestaurant({
      id: restaurant.id,
      name: restaurant.name,
      lat: restaurant.lat,
      lng: restaurant.lng,
      prepMins: item.prep_mins ?? restaurant.avg_prep_mins,
    });
    cart.addItem({
      menu_item_id: item.id,
      name: item.name,
      offline_price: Number(item.offline_price),
      is_veg: item.is_veg,
    });
  }

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />;
  }

  if (!restaurant) {
    return <p className="text-sm text-slate-500">Restaurant not found.</p>;
  }

  return (
    <div className="space-y-4 pb-24">
      <section className="animate-rise relative overflow-hidden rounded-3xl bg-slate-900 p-5 text-white">
        {restaurant.image_url && (
          <img
            src={restaurant.image_url}
            alt={restaurant.name}
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        )}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(to top, rgba(15,23,42,0.95) 10%, rgba(15,23,42,0.72) 100%)",
          }}
        />
        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                {restaurant.cuisine_tags.join(" · ")}
              </p>
              <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold">
                {restaurant.name}
              </h1>
            </div>
            {restaurant.rating != null && (
              <div className="shrink-0 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-center text-white shadow-sm">
                <div className="flex items-center justify-center gap-1 text-sm font-bold">
                  {restaurant.rating.toFixed(1)}
                  <Star className="h-3.5 w-3.5 fill-white" />
                </div>
                {restaurant.rating_count != null && (
                  <p className="text-[10px] text-emerald-100">
                    {restaurant.rating_count}+ ratings
                  </p>
                )}
              </div>
            )}
          </div>

          <p className="mt-2 text-sm text-slate-200">{restaurant.address}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone={menu.length > 0 ? "emerald" : "amber"}>
              {!restaurant.is_open ? "Kitchen closed" : menu.length > 0
                ? "Offline dine-in prices"
                : "Menu pending upload"}
            </Badge>
            <Badge tone="slate" className="!bg-white/10 !text-white !ring-white/15">
              Prep ~{restaurant.avg_prep_mins} mins
            </Badge>
            {restaurant.is_pure_veg && (
              <Badge tone="emerald" className="!bg-emerald-500/20 !text-emerald-200 !ring-emerald-400/30">
                Pure Veg
              </Badge>
            )}
            {restaurant.fssai_number && (
              <Badge tone="slate" className="!bg-white/10 !text-white !ring-white/15">
                FSSAI {restaurant.fssai_number.slice(-6)}
              </Badge>
            )}
          </div>
        </div>
      </section>

      {menu.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
          <p className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
            No menu uploaded yet
          </p>
          <p className="text-xs leading-relaxed text-slate-500">
            This restaurant&apos;s location and address are verified from
            OpenStreetMap. Check back once the shop publishes its counter menu.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Link href="/">
              <Button size="sm" variant="outline">
                Back to restaurants
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder={`Search in ${restaurant.name}…`}
                className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 shadow-sm outline-none focus:border-emerald-500"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setVegOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${
                  vegOnly
                    ? "bg-emerald-600 text-white ring-emerald-600"
                    : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                <Leaf className="h-3 w-3" />
                Veg Only
              </button>
              <button
                type="button"
                onClick={() => setUnder149Only((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${
                  under149Only
                    ? "bg-slate-900 text-white ring-slate-900"
                    : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                <Tag className="h-3 w-3" />
                Under ₹149
              </button>
            </div>

            {categories.length > 2 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={
                      activeCategory === cat
                        ? "shrink-0 rounded-xl bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
                        : "shrink-0 rounded-xl bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    }
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500">
            Comparing your NetBite offline counter price side-by-side vs estimated Swiggy
            &amp; Zomato menu prices. Zero packaging fees.
          </p>

          {grouped.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              <p>No dishes match your filter.</p>
              <button
                type="button"
                onClick={() => {
                  setMenuSearch("");
                  setVegOnly(false);
                  setUnder149Only(false);
                  setActiveCategory("All");
                }}
                className="mt-2 text-xs font-bold text-emerald-700 hover:underline"
              >
                Show full menu
              </button>
            </div>
          ) : (
            grouped.map(([category, items]) => (
              <section key={category} className="space-y-2.5">
                <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
                  {category} ({items.length})
                </h2>
                {items.map((item, idx) => {
                  const qty = qtyOf(item.id);
                  const isPocketDeal = Number(item.offline_price) <= 149;
                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
                    >
                      <div className="flex gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={
                                item.is_veg
                                  ? "inline-block h-3 w-3 shrink-0 rounded-sm border border-emerald-600 p-[1px]"
                                  : "inline-block h-3 w-3 shrink-0 rounded-sm border border-rose-600 p-[1px]"
                              }
                            >
                              <span
                                className={
                                  item.is_veg
                                    ? "block h-full w-full rounded-full bg-emerald-600"
                                    : "block h-full w-full rounded-full bg-rose-600"
                                }
                              />
                            </span>
                            {idx === 0 && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                ★ Popular
                              </span>
                            )}
                            {isPocketDeal && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                Pocket deal
                              </span>
                            )}
                            {!item.is_available && (
                              <Badge tone="rose">Out of stock</Badge>
                            )}
                          </div>

                          <h3 className="mt-1 text-sm font-semibold text-slate-900">
                            {item.name}
                          </h3>
                          {item.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                              {item.description}
                            </p>
                          )}
                          <div className="mt-2">
                            <PriceCompare offlinePrice={Number(item.offline_price)} />
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-center justify-between gap-2">
                          {item.image_url && (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="h-20 w-24 rounded-xl object-cover ring-1 ring-slate-200"
                            />
                          )}
                          {item.is_available && restaurant.is_open ? (
                            qty === 0 ? (
                              <Button
                                size="sm"
                                className="w-24"
                                onClick={() => add(item)}
                              >
                                ADD +
                              </Button>
                            ) : (
                              <div className="flex w-24 items-center justify-between rounded-xl bg-slate-900 p-1 text-white">
                                <button
                                  type="button"
                                  className="rounded-lg p-1 hover:bg-white/10"
                                  aria-label={`Decrease quantity of ${item.name}`}
                                  onClick={() => cart.setQty(item.id, qty - 1)}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="text-center text-xs font-bold">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  className="rounded-lg p-1 hover:bg-white/10"
                                  aria-label={`Increase quantity of ${item.name}`}
                                  disabled={qty >= 20}
                                  onClick={() => add(item)}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            ))
          )}
        </>
      )}

      {cartCount > 0 && (
        <div className="animate-cart-bar fixed bottom-4 left-1/2 z-50 w-[min(100%-2rem,28rem)] -translate-x-1/2">
          <Link
            href="/cart"
            className="flex items-center justify-between rounded-2xl bg-emerald-500 px-4 py-3.5 text-white shadow-lg shadow-emerald-500/30"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {cartCount} item{cartCount > 1 ? "s" : ""} · {formatINR(cartTotal)}
              </p>
              {cart.restaurantId !== restaurant.id && cart.restaurantName && (
                <p className="truncate text-[11px] text-emerald-100">
                  In cart from {cart.restaurantName}
                </p>
              )}
            </div>
            <span className="shrink-0 text-sm font-bold">View cart →</span>
          </Link>
        </div>
      )}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Flame, RotateCcw, ShoppingBag, Sparkles, Utensils, X } from "lucide-react";
import type { NetBiteMenuItem, NetBiteRestaurant } from "@/lib/netbite-data";
import { DietBadge } from "@/components/DietBadge";
import {
  BONDABITES_KITCHEN,
  MEAL_COURSE_ORDER,
  MEAL_COURSES,
  type MealCourseConfig,
  type NonVegMainVariant,
  type SnackSizeId,
} from "@/lib/snack-builder-data";
import {
  buildPlateSummarySnapshot,
  usePlateStore,
} from "@/store/plate";
import { useCart } from "@/store/cart";

interface PourParticle {
  id: number;
  color: string;
  offsetX: number;
  targetX: number;
  targetY: number;
}

interface SnackBuilderSectionProps {
  onAddConfiguredSnack: (
    restaurant: NetBiteRestaurant,
    items: NetBiteMenuItem[]
  ) => void;
  onOpenCart: () => void;
}

export function SnackBuilderSection({
  onAddConfiguredSnack,
  onOpenCart,
}: SnackBuilderSectionProps) {
  const activeMeal = usePlateStore((s) => s.activeMeal);
  const dietMode = usePlateStore((s) => s.dietMode);
  const drafts = usePlateStore((s) => s.drafts);
  const setActiveMeal = usePlateStore((s) => s.setActiveMeal);
  const setStoreDietMode = usePlateStore((s) => s.setDietMode);
  const setBaseStyle = usePlateStore((s) => s.setBaseStyle);
  const setSize = usePlateStore((s) => s.setSize);
  const toggleStoreAddon = usePlateStore((s) => s.toggleAddon);
  const updateDraftHint = usePlateStore((s) => s.updateDraftHint);
  const markCooked = usePlateStore((s) => s.markCooked);
  const unCook = usePlateStore((s) => s.unCook);
  const setAddedFeedback = usePlateStore((s) => s.setAddedFeedback);
  const cartItems = useCart((s) => s.items);

  const [isCooking, setIsCooking] = useState(false);
  const [particles, setParticles] = useState<PourParticle[]>([]);
  const particleIdRef = useRef(0);
  const plateRef = useRef<HTMLDivElement | null>(null);

  const course = MEAL_COURSES[activeMeal];
  const draft = drafts[activeMeal];
  const plateSnapshot = buildPlateSummarySnapshot({
    mealId: activeMeal,
    dietMode,
    draft,
  });
  const isPlateInCart =
    draft.addedFeedback &&
    plateSnapshot.cartItems.length > 0 &&
    plateSnapshot.cartItems.some((ci) =>
      cartItems.some((c) => c.menu_item_id === ci.id)
    );
  const useNonVegMain = plateSnapshot.isNonVegMain;
  const activeMain: MealCourseConfig | NonVegMainVariant = useNonVegMain
    ? course.nonVegVariant
    : course;

  function sortNonVegFirst<T extends { isVeg: boolean }>(list: T[]): T[] {
    if (dietMode !== "nonveg") return list;
    return [...list.filter((i) => !i.isVeg), ...list.filter((i) => i.isVeg)];
  }

  const visibleAddons = sortNonVegFirst(
    dietMode === "veg" ? course.addons.filter((a) => a.isVeg) : course.addons
  );

  function handleDietModeChange(nextMode: "all" | "nonveg" | "veg") {
    if (isCooking || nextMode === dietMode) return;
    setStoreDietMode(nextMode);
  }

  function handleBaseStyleChange(nextIsNonVeg: boolean) {
    if (isCooking) return;
    setBaseStyle(nextIsNonVeg, activeMeal);
  }

  const sizeMeta = activeMain.sizes[draft.size];
  const activeAddonIds = draft.addons.filter((id) =>
    visibleAddons.some((a) => a.id === id)
  );

  const { addonsSum, totalWithAddons, otherAppsEstimate } = plateSnapshot;

  function triggerPourParticles(color: string, sourceEl?: HTMLElement | null) {
    let startOffset = 0;
    if (sourceEl && plateRef.current) {
      const sRect = sourceEl.getBoundingClientRect();
      const pRect = plateRef.current.getBoundingClientRect();
      startOffset =
        sRect.left + sRect.width / 2 - (pRect.left + pRect.width / 2);
    }
    const batch: PourParticle[] = Array.from({ length: 10 }, () => {
      particleIdRef.current += 1;
      return {
        id: particleIdRef.current,
        color,
        offsetX: startOffset * 0.35,
        targetX: (Math.random() - 0.5) * 46,
        targetY: (Math.random() - 0.5) * 32,
      };
    });
    setParticles((prev) => [...prev, ...batch]);
    window.setTimeout(() => {
      const ids = new Set(batch.map((b) => b.id));
      setParticles((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 750);
  }

  function toggleAddon(id: string, e: React.MouseEvent<HTMLButtonElement>) {
    if (isCooking) return;
    const ad = course.addons.find((a) => a.id === id);
    if (!ad) return;

    const alreadySelected = draft.addons.includes(id);
    if (!alreadySelected && ad.placement === "bowl") {
      triggerPourParticles("#F5C032", e.currentTarget);
    }

    toggleStoreAddon(id, activeMeal);
  }

  function handleCookOrAdd() {
    if (isCooking) return;

    if (!draft.isCooked) {
      updateDraftHint(activeMain.cookingButtonLabel, activeMeal);
      setIsCooking(true);
      const targetMeal = activeMeal;
      window.setTimeout(() => {
        setIsCooking(false);
        markCooked(targetMeal);
      }, 1450);
      return;
    }

    if (isPlateInCart) {
      onOpenCart();
      return;
    }

    onAddConfiguredSnack(BONDABITES_KITCHEN, plateSnapshot.cartItems);
    setAddedFeedback(true, activeMeal);
    onOpenCart();
  }

  const plateItemScaleClass =
    draft.size === "S"
      ? "w-[30%]"
      : draft.size === "L"
        ? "w-[42%]"
        : "w-[36%]";

  const leftAddons = visibleAddons.filter(
    (a) => a.placement === "left" && activeAddonIds.includes(a.id)
  );
  const rightAddons = visibleAddons.filter(
    (a) => a.placement === "right" && activeAddonIds.includes(a.id)
  );
  const bowlAddons = visibleAddons.filter(
    (a) => a.placement === "bowl" && activeAddonIds.includes(a.id)
  );

  const hasAnyNonVegOnPlate =
    useNonVegMain ||
    activeAddonIds.some(
      (id) => visibleAddons.find((a) => a.id === id)?.isVeg === false
    );

  return (
    <section
      id="build-snack"
      className="relative border-b border-[#262626] bg-[#0D0D0D] py-14 sm:py-20"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            "radial-gradient(circle at 75% 45%, rgba(255,90,31,0.14), transparent 48%), radial-gradient(circle at 18% 80%, rgba(184,255,59,0.08), transparent 42%)",
        }}
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* Top Row: Diet Preference Filter + 5 Daily Meal Tabs */}
        <div className="mb-8 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-[#B8FF3B]">
              <Utensils className="h-3.5 w-3.5 text-[#FF5A1F]" />
              All-Day Interactive Banana Leaf Kitchen
            </div>

            {/* Global Diet Mode Filter (All / Non-Veg / Pure Veg) */}
            <div
              role="group"
              aria-label="Filter menu by dietary preference"
              className="inline-flex w-fit items-center gap-1 rounded-full border border-[#262626] bg-[#161616] p-1"
            >
              {(
                [
                  { id: "all", label: "All · Veg & Non-Veg", isVeg: null },
                  { id: "nonveg", label: "Non-Veg", isVeg: false },
                  { id: "veg", label: "Pure Veg", isVeg: true },
                ] as const
              ).map((opt) => {
                const active = dietMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isCooking}
                    onClick={() => handleDietModeChange(opt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                      active
                        ? opt.id === "nonveg"
                          ? "bg-rose-500 text-white shadow-[0_0_14px_rgba(244,63,94,0.4)]"
                          : opt.id === "veg"
                            ? "bg-emerald-500 text-[#0D0D0D] shadow-[0_0_14px_rgba(16,185,129,0.4)]"
                            : "bg-white text-[#0D0D0D]"
                        : "text-[#A1A1AA] hover:text-white"
                    }`}
                  >
                    {opt.isVeg !== null && <DietBadge isVeg={opt.isVeg} size="xs" />}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Choose meal menu"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
          >
            {MEAL_COURSE_ORDER.map((id) => {
              const c = MEAL_COURSES[id];
              const d = drafts[id];
              const tabNonVeg = dietMode !== "veg" && d.isNonVegMain;
              const tabPrice = tabNonVeg
                ? c.nonVegVariant.sizes.M.basePrice
                : c.sizes.M.basePrice;
              const active = activeMeal === id;
              const hasItemsOnLeaf = d.addons.length > 0;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  disabled={isCooking}
                  onClick={() => setActiveMeal(id)}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition sm:text-sm ${
                    active
                      ? "border-[#FF5A1F] bg-[#FF5A1F] text-white shadow-[0_0_20px_rgba(255,90,31,0.38)]"
                      : "border-[#262626] bg-[#161616] text-[#A1A1AA] hover:border-white/30 hover:text-white"
                  }`}
                >
                  <span>{c.tabLabel}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? "text-white/90" : "text-[#B8FF3B]"
                    }`}
                  >
                    ₹{tabPrice}+
                  </span>
                  {hasItemsOnLeaf && !active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#B8FF3B]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-12">
          {/* LEFT COLUMN ON DESKTOP: CONTROLS & OPTIONS */}
          <div className="order-2 space-y-6 lg:order-1 lg:col-span-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A1F]/40 bg-[#FF5A1F]/10 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-[#FF5A1F]">
                    <Flame className="h-3.5 w-3.5" />
                    {dietMode === "veg"
                      ? course.timeBadge.replace(/Veg & Non-Veg/i, "Pure Veg")
                      : course.timeBadge}
                  </span>
                  <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    {course.titlePrefix}{" "}
                    <span className="italic text-[#FF5A1F]">
                      {course.titleAccent}
                    </span>
                  </h2>
                  <p className="mt-1.5 text-sm text-[#A1A1AA]">
                    {course.subtitle}
                  </p>
                </div>

                {/* S / M / L Size Toggle */}
                <div
                  role="group"
                  aria-label="Select portion size"
                  className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#161616] p-1"
                >
                  {(["S", "M", "L"] as SnackSizeId[]).map((sKey) => {
                    const s = activeMain.sizes[sKey];
                    const active = draft.size === sKey;
                    return (
                      <button
                        key={sKey}
                        type="button"
                        disabled={isCooking}
                        title={s.portionNote || s.label}
                        onClick={() => {
                          if (!isCooking) setSize(sKey, activeMeal);
                        }}
                        className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                          active
                            ? "bg-white text-[#0D0D0D] shadow-sm"
                            : "text-[#A1A1AA] hover:text-white"
                        }`}
                      >
                        <span>{sKey}</span>
                        <span className="font-mono text-[10px] opacity-80">
                          ₹{s.basePrice}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Base Dish Selector: Veg Base vs Non-Veg Special */}
              {dietMode !== "veg" && (
                <div
                  role="group"
                  aria-label="Choose plate base variant"
                  className="grid grid-cols-2 gap-2.5"
                >
                  <button
                    type="button"
                    disabled={isCooking}
                    onClick={() => handleBaseStyleChange(false)}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                      !useNonVegMain
                        ? "border-emerald-400/70 bg-emerald-500/10 text-white shadow-[0_0_16px_rgba(16,185,129,0.16)]"
                        : "border-[#262626] bg-[#161616] text-[#A1A1AA] hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <DietBadge isVeg size="sm" />
                      <span className="truncate text-xs font-bold">
                        {course.dishLabel}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs font-bold text-[#B8FF3B]">
                      ₹{course.sizes[draft.size].basePrice}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isCooking}
                    onClick={() => handleBaseStyleChange(true)}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                      useNonVegMain
                        ? "border-rose-500/80 bg-rose-500/10 text-white shadow-[0_0_18px_rgba(244,63,94,0.2)]"
                        : "border-[#262626] bg-[#161616] text-[#A1A1AA] hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <DietBadge isVeg={false} size="sm" />
                      <span className="truncate text-xs font-bold">
                        {course.nonVegVariant.dishLabel}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs font-bold text-[#FF5A1F]">
                      ₹{course.nonVegVariant.sizes[draft.size].basePrice}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Plate Add-ons (Extra Dishes to Add on Your Leaf) */}
            <div className="space-y-3 rounded-3xl border border-[#262626] bg-[#161616]/90 p-5">
              <div className="flex items-center gap-3">
                <h3 className="text-base font-bold italic text-white">
                  {dietMode === "veg"
                    ? "Dishes to Add — Pure Veg Sides & Chutneys"
                    : course.addonsHeading}
                </h3>
                <div className="h-[2px] flex-1 rounded-full bg-gradient-to-r from-[#FF5A1F] to-[#FF5A1F]/10" />
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                    plateSnapshot.addons.length > 0
                      ? "bg-[#B8FF3B]/15 text-[#B8FF3B] ring-1 ring-[#B8FF3B]/35"
                      : "bg-[#0D0D0D] text-[#A1A1AA] ring-1 ring-[#262626]"
                  }`}
                >
                  {plateSnapshot.addons.length > 0
                    ? `${plateSnapshot.addons.length} added · +₹${addonsSum}`
                    : "Tap to add"}
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA]">
                {dietMode === "veg"
                  ? "Pick crispy pure-veg dishes to add onto your banana leaf"
                  : course.addonsSubtitle}
              </p>

              <div
                className={`grid gap-2 sm:gap-2.5 ${
                  visibleAddons.length <= 5
                    ? "grid-cols-3 sm:grid-cols-5"
                    : "grid-cols-3 sm:grid-cols-6"
                }`}
              >
                {visibleAddons.map((ad) => {
                  const active = activeAddonIds.includes(ad.id);
                  return (
                    <button
                      key={ad.id}
                      type="button"
                      onClick={(e) => toggleAddon(ad.id, e)}
                      className="group flex flex-col items-center gap-1.5 text-center transition active:scale-95"
                    >
                      <span
                        className={`relative grid aspect-square w-full max-w-[68px] place-items-center rounded-full border-2 bg-[#0D0D0D] p-1.5 transition ${
                          active
                            ? "border-[#FF5A1F] shadow-[0_0_16px_rgba(255,90,31,0.35)]"
                            : "border-[#262626] group-hover:border-white/30"
                        }`}
                      >
                        <img
                          src={ad.img}
                          alt={ad.name}
                          className="h-full w-full rounded-full object-contain"
                        />
                        <DietBadge
                          isVeg={ad.isVeg}
                          size="xs"
                          className="absolute -left-0.5 -top-0.5"
                        />
                        {active && (
                          <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[#FF5A1F] text-white shadow">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-semibold leading-tight text-white">
                        {ad.name}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          ad.price === 0 ? "text-[#B8FF3B]" : "text-[#FF5A1F]"
                        }`}
                      >
                        {ad.price === 0 ? "Free" : `+₹${ad.price}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cook / Add to Cart CTA */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCookOrAdd}
                disabled={isCooking}
                className={`flex min-h-[56px] w-full items-center justify-between rounded-full px-6 text-sm font-bold transition active:scale-[0.99] sm:text-base ${
                  draft.isCooked
                    ? "bg-[#B8FF3B] text-[#0D0D0D] shadow-[0_0_28px_rgba(184,255,59,0.32)] hover:brightness-105"
                    : "bg-gradient-to-r from-[#FF7B29] via-[#FF5A1F] to-[#EA5400] text-white shadow-[0_10px_28px_rgba(255,90,31,0.38)] hover:brightness-110"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  {draft.isCooked ? (
                    <ShoppingBag className="h-5 w-5" />
                  ) : (
                    <Flame
                      className={`h-5 w-5 ${isCooking ? "animate-bounce" : ""}`}
                    />
                  )}
                  <span>
                    {isCooking
                      ? activeMain.cookingButtonLabel
                      : draft.isCooked
                        ? isPlateInCart
                          ? "Added! View NetBite Cart"
                          : "Add to Cart"
                        : activeMain.cookButtonLabel}
                  </span>
                </span>

                <span className="inline-flex items-center gap-2 font-mono">
                  {addonsSum > 0 && (
                    <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">
                      +₹{addonsSum} dishes
                    </span>
                  )}
                  <span className="text-lg font-extrabold">
                    ₹{totalWithAddons}
                  </span>
                </span>
              </button>

              {draft.isCooked && (
                <button
                  type="button"
                  onClick={() => {
                    unCook(activeMeal);
                  }}
                  className="mx-auto flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Adjust plate before preparing
                </button>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN ON DESKTOP: LIVE INTERACTIVE PLATE */}
          <div className="order-1 lg:sticky lg:top-24 lg:order-2 lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-[#262626] bg-[#161616] p-5 sm:p-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <DietBadge isVeg={!hasAnyNonVegOnPlate} size="sm" />
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B8FF3B]">
                    {activeMain.dishLabel} · {sizeMeta.label}
                    {sizeMeta.portionNote ? ` (${sizeMeta.portionNote})` : ""}
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#262626] bg-[#0D0D0D] px-2.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                  <Sparkles className="h-3 w-3 text-[#FF5A1F]" />
                  {draft.isCooked
                    ? activeMain.cookedStatusLabel
                    : isCooking
                      ? activeMain.cookingStatusLabel
                      : activeMain.rawStatusLabel}
                </span>
              </div>

              <div
                ref={plateRef}
                className="relative mx-auto aspect-[693/444] w-full max-w-[490px]"
              >
                <div
                  className="pointer-events-none absolute inset-4 rounded-full opacity-55 blur-2xl"
                  style={{
                    background: isCooking
                      ? "radial-gradient(circle, rgba(255,106,20,0.45), transparent 70%)"
                      : "radial-gradient(circle, rgba(255,90,31,0.16), transparent 70%)",
                  }}
                />

                <img
                  src="/bondabites/plate-empty-trans.png"
                  alt="Clay plate with fresh banana leaf"
                  className="relative z-0 h-full w-full object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.8)]"
                />

                {/* Left Banana Leaf Add-ons */}
                <AnimatePresence>
                  {leftAddons.map((ad, idx) => {
                    const posClass =
                      idx === 0
                        ? "left-[10%] top-[16%] w-[23%]"
                        : idx === 1
                          ? "left-[5%] top-[44%] w-[21%]"
                          : "left-[14%] top-[30%] w-[20%]";
                    return (
                      <motion.img
                        key={ad.id}
                        src={ad.plateImg}
                        alt={ad.fullName}
                        initial={{ opacity: 0, y: -26, scale: 0.72 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.7 }}
                        transition={{ type: "spring", stiffness: 320, damping: 22 }}
                        className={`pointer-events-none absolute z-10 object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.6)] ${posClass}`}
                      />
                    );
                  })}
                </AnimatePresence>

                {/* Right Banana Leaf Add-ons */}
                <AnimatePresence>
                  {rightAddons.map((ad, idx) => {
                    const posClass =
                      idx === 0
                        ? "right-[10%] top-[16%] w-[23%]"
                        : idx === 1
                          ? "right-[5%] top-[44%] w-[21%]"
                          : "right-[14%] top-[30%] w-[20%]";
                    return (
                      <motion.img
                        key={ad.id}
                        src={ad.plateImg}
                        alt={ad.fullName}
                        initial={{ opacity: 0, y: -26, scale: 0.72 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.7 }}
                        transition={{ type: "spring", stiffness: 320, damping: 22 }}
                        className={`pointer-events-none absolute z-10 object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.6)] ${posClass}`}
                      />
                    );
                  })}
                </AnimatePresence>

                {/* Bottom Katori Bowls Row */}
                <div className="pointer-events-none absolute bottom-[11%] left-1/2 z-20 flex -translate-x-1/2 items-center justify-center gap-2">
                  <AnimatePresence>
                    {bowlAddons.map((ad) => (
                      <motion.img
                        key={ad.id}
                        src={ad.plateImg}
                        alt={ad.fullName}
                        initial={{ opacity: 0, scale: 0.4, y: -16 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.4 }}
                        transition={{
                          type: "spring",
                          stiffness: 340,
                          damping: 22,
                        }}
                        className="h-12 w-12 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.7)] sm:h-14 sm:w-14"
                      />
                    ))}
                  </AnimatePresence>
                </div>

                {/* Center Dish (Pre-Cook -> Flame Sizzle -> Plated Hot) */}
                <div
                  className={`absolute left-1/2 top-[41%] z-10 aspect-square -translate-x-1/2 -translate-y-1/2 transition-all duration-300 ${plateItemScaleClass}`}
                >
                  <motion.img
                    key={`${course.id}-${useNonVegMain ? "nv" : "veg"}-raw`}
                    src={activeMain.rawImg}
                    alt={activeMain.rawAlt}
                    initial={{ opacity: 0, scale: 0.55 }}
                    animate={
                      isCooking
                        ? {
                            opacity: 1,
                            scale: [1, 1.05, 0.98, 1.04],
                            rotate: [-2, 2, -2, 1],
                          }
                        : {
                            opacity:
                              draft.isCooked &&
                              activeMain.rawImg !== activeMain.cookedImg
                                ? 0
                                : 1,
                            scale:
                              draft.isCooked &&
                              activeMain.rawImg !== activeMain.cookedImg
                                ? 1.06
                                : 1,
                            rotate: 0,
                          }
                    }
                    transition={
                      isCooking
                        ? { repeat: Infinity, duration: 0.25 }
                        : { duration: 0.4 }
                    }
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.65)]"
                  />
                  {activeMain.rawImg !== activeMain.cookedImg && (
                    <motion.img
                      key={`${course.id}-${useNonVegMain ? "nv" : "veg"}-cooked`}
                      src={activeMain.cookedImg}
                      alt={activeMain.cookedAlt}
                      initial={false}
                      animate={{
                        opacity: draft.isCooked ? 1 : 0,
                        scale: draft.isCooked ? 1 : 0.88,
                      }}
                      transition={{ duration: 0.45 }}
                      className="pointer-events-none absolute inset-0 h-full w-full object-contain drop-shadow-[0_14px_22px_rgba(255,106,20,0.32)]"
                    />
                  )}

                  {/* Flame Effect while cooking */}
                  {isCooking && (
                    <div className="pointer-events-none absolute -inset-6 z-30 flex items-end justify-center">
                      <div className="absolute inset-2 animate-pulse rounded-full bg-orange-500/40 blur-xl" />
                      {[0, 1, 2, 3].map((idx) => (
                        <motion.span
                          key={idx}
                          animate={{
                            y: [4, -14, 2],
                            scaleY: [0.9, 1.25, 0.95],
                            opacity: [0.8, 1, 0.75],
                          }}
                          transition={{
                            repeat: Infinity,
                            duration: 0.35,
                            delay: idx * 0.08,
                          }}
                          className="mx-1 h-16 w-7 rounded-full bg-gradient-to-t from-yellow-200 via-[#FF6A14] to-transparent blur-[2px]"
                        />
                      ))}
                    </div>
                  )}

                  {/* Steam Effect after cooking */}
                  {draft.isCooked && (
                    <div className="pointer-events-none absolute -top-10 left-0 right-0 z-30 flex justify-center gap-3">
                      {[0, 1, 2].map((idx) => (
                        <motion.span
                          key={idx}
                          animate={{
                            y: [8, -28],
                            opacity: [0, 0.6, 0],
                            scaleX: [0.8, 1.5],
                          }}
                          transition={{
                            repeat: Infinity,
                            duration: 2.2,
                            delay: idx * 0.65,
                          }}
                          className="h-10 w-5 rounded-full bg-white/30 blur-md"
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Animated Pour Particles */}
                {particles.map((p) => (
                  <motion.span
                    key={p.id}
                    initial={{
                      x: p.offsetX,
                      y: -85,
                      scale: 1.2,
                      opacity: 0.95,
                    }}
                    animate={{
                      x: p.targetX,
                      y: p.targetY,
                      scale: 0.35,
                      opacity: 0,
                    }}
                    transition={{ duration: 0.62, ease: "easeOut" }}
                    style={{ backgroundColor: p.color }}
                    className="pointer-events-none absolute left-1/2 top-[41%] z-40 h-2.5 w-2.5 rounded-full"
                  />
                ))}
              </div>

              <p className="mt-3 text-center text-xs text-[#A1A1AA]">
                {draft.hint}
              </p>

              {/* On Your Leaf Now: Live Check Strip for Added Dishes */}
              <div className="mt-3 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                    On Your Leaf Now ({plateSnapshot.addons.length} {plateSnapshot.addons.length === 1 ? "added dish" : "added dishes"})
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      isPlateInCart
                        ? "bg-[#B8FF3B]/20 text-[#B8FF3B]"
                        : draft.isCooked
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-[#161616] text-[#A1A1AA]"
                    }`}
                  >
                    {isPlateInCart
                      ? "In Bag ✓"
                      : draft.isCooked
                        ? "Cooked & Ready"
                        : "Draft Plate"}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B8FF3B]/35 bg-[#B8FF3B]/10 px-2.5 py-1 text-[11px] font-semibold text-white">
                    <DietBadge isVeg={!useNonVegMain} size="xs" />
                    <span>
                      {activeMain.dishLabel} ({draft.size}) · ₹{sizeMeta.basePrice}
                    </span>
                  </span>

                  {plateSnapshot.addons.map((ad) => (
                    <button
                      key={ad.id}
                      type="button"
                      disabled={isCooking}
                      onClick={() => toggleStoreAddon(ad.id, activeMeal)}
                      title={`Remove ${ad.fullName} from banana leaf`}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:border-rose-400 hover:bg-rose-500/15"
                    >
                      <DietBadge isVeg={ad.isVeg} size="xs" />
                      <span>{ad.name}</span>
                      <span className="font-mono text-[10px] text-[#B8FF3B]">
                        {ad.price === 0 ? "Free" : `+₹${ad.price}`}
                      </span>
                      <X className="h-3 w-3 text-[#A1A1AA]" />
                    </button>
                  ))}

                  {plateSnapshot.addons.length === 0 && (
                    <span className="text-[11px] text-[#A1A1AA]">
                      No extra dishes added yet — tap dishes on the left to place on your banana leaf.
                    </span>
                  )}
                </div>
              </div>

              {/* NetBite Transparent Pricing Comparison Footer */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 font-mono text-xs">
                <div>
                  <span className="text-[#A1A1AA]">NetBite Counter Rate: </span>
                  <strong className="text-base text-[#B8FF3B]">
                    ₹{totalWithAddons}
                  </strong>
                </div>
                <span className="text-[#A1A1AA]">
                  Other apps ~
                  <span className="line-through">₹{otherAppsEstimate}</span> · Save{" "}
                  <strong className="text-[#FF5A1F]">
                    ₹{Math.max(0, otherAppsEstimate - totalWithAddons)}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

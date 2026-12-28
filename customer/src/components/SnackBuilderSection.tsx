"use client";

import Image, { getImageProps } from "next/image";
import { memo, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Check, Flame, RotateCcw, ShoppingBag, Sparkles, Utensils } from "lucide-react";
import type { NetBiteMenuItem, NetBiteRestaurant } from "@/lib/netbite-data";
import { DietBadge } from "@/components/DietBadge";
import {
  BONDABITES_KITCHEN,
  MEAL_COURSE_ORDER,
  MEAL_COURSES,
  type DietPreference,
  type MealCategoryId,
  type MealCourseConfig,
  type NonVegMainVariant,
  type SnackSizeId,
} from "@/lib/snack-builder-data";

interface PourParticle {
  id: number;
  color: string;
  offsetX: number;
  targetX: number;
  targetY: number;
}

interface MealPlateDraft {
  size: SnackSizeId;
  isNonVegMain: boolean;
  ingredients: string[];
  addons: string[];
  isCooked: boolean;
  addedFeedback: boolean;
  hint: string;
}

function createInitialDraft(courseId: MealCategoryId): MealPlateDraft {
  return {
    size: "M",
    isNonVegMain: false,
    ingredients: [],
    addons: [],
    isCooked: false,
    addedFeedback: false,
    hint: MEAL_COURSES[courseId].emptyHint,
  };
}

interface SnackBuilderSectionProps {
  onAddConfiguredSnack: (
    restaurant: NetBiteRestaurant,
    items: NetBiteMenuItem[]
  ) => void;
  onOpenCart: () => void;
}

function plateImage(src: string, width: number) {
  const { props } = getImageProps({ src, width, height: width, alt: "", loading: "eager" });
  return { srcSet: props.srcSet, src: props.src, decoding: props.decoding };
}

export const SnackBuilderSection = memo(function SnackBuilderSection({
  onAddConfiguredSnack,
  onOpenCart,
}: SnackBuilderSectionProps) {
  const [activeMeal, setActiveMeal] = useState<MealCategoryId>("snacks");
  const [dietMode, setDietMode] = useState<DietPreference>("all");
  const [drafts, setDrafts] = useState<Record<MealCategoryId, MealPlateDraft>>({
    snacks: createInitialDraft("snacks"),
    breakfast: createInitialDraft("breakfast"),
    meals: createInitialDraft("meals"),
    lunch: createInitialDraft("lunch"),
    dinner: createInitialDraft("dinner"),
  });
  const [isCooking, setIsCooking] = useState(false);
  const [particles, setParticles] = useState<PourParticle[]>([]);
  const particleIdRef = useRef(0);
  const plateRef = useRef<HTMLDivElement | null>(null);

  const plateVisible = useInView(plateRef, { margin: "80px" });
  const reduceMotion = useReducedMotion();
  const course = MEAL_COURSES[activeMeal];
  const draft = drafts[activeMeal];
  const useNonVegMain = dietMode === "veg" ? false : draft.isNonVegMain;
  const activeMain: MealCourseConfig | NonVegMainVariant = useNonVegMain
    ? course.nonVegVariant
    : course;

  function sortNonVegFirst<T extends { isVeg: boolean }>(list: T[]): T[] {
    if (dietMode !== "nonveg") return list;
    return [...list.filter((i) => !i.isVeg), ...list.filter((i) => i.isVeg)];
  }

  const visibleIngredients = sortNonVegFirst(
    dietMode === "veg"
      ? course.ingredients.filter((i) => i.isVeg)
      : course.ingredients
  );
  const visibleAddons = sortNonVegFirst(
    dietMode === "veg" ? course.addons.filter((a) => a.isVeg) : course.addons
  );

  function updateActiveDraft(updater: (prev: MealPlateDraft) => MealPlateDraft) {
    setDrafts((prev) => ({
      ...prev,
      [activeMeal]: updater(prev[activeMeal]),
    }));
  }

  function handleDietModeChange(nextMode: DietPreference) {
    if (isCooking || nextMode === dietMode) return;
    setDietMode(nextMode);
    setDrafts((prev) => {
      const updated = { ...prev };
      for (const mealId of MEAL_COURSE_ORDER) {
        const c = MEAL_COURSES[mealId];
        const d = prev[mealId];
        if (nextMode === "veg") {
          const vegIngIds = d.ingredients.filter(
            (id) => c.ingredients.find((i) => i.id === id)?.isVeg !== false
          );
          const vegAddonIds = d.addons.filter(
            (id) => c.addons.find((a) => a.id === id)?.isVeg !== false
          );
          const changed =
            d.isNonVegMain ||
            vegIngIds.length !== d.ingredients.length ||
            vegAddonIds.length !== d.addons.length;
          updated[mealId] = {
            ...d,
            isNonVegMain: false,
            ingredients: vegIngIds,
            addons: vegAddonIds,
            isCooked: changed ? false : d.isCooked,
            addedFeedback: changed ? false : d.addedFeedback,
            hint: changed ? `Pure Veg ${c.dishLabel} selected` : d.hint,
          };
        } else if (nextMode === "nonveg") {
          updated[mealId] = {
            ...d,
            isNonVegMain: true,
            isCooked: d.isNonVegMain ? d.isCooked : false,
            addedFeedback: d.isNonVegMain ? d.addedFeedback : false,
            hint: `${c.nonVegVariant.dishLabel} special active`,
          };
        }
      }
      return updated;
    });
  }

  function handleBaseStyleChange(nextIsNonVeg: boolean) {
    if (isCooking) return;
    if (nextIsNonVeg && dietMode === "veg") {
      setDietMode("all");
    } else if (!nextIsNonVeg && dietMode === "nonveg") {
      setDietMode("all");
    }
    const nextTarget = nextIsNonVeg ? course.nonVegVariant : course;
    updateActiveDraft((prev) => ({
      ...prev,
      isNonVegMain: nextIsNonVeg,
      isCooked: false,
      addedFeedback: false,
      hint: `Switched base to ${nextTarget.dishLabel} (₹${nextTarget.sizes[prev.size].basePrice})`,
    }));
  }

  const sizeMeta = activeMain.sizes[draft.size];
  const activeIngredientIds = draft.ingredients.filter((id) =>
    visibleIngredients.some((i) => i.id === id)
  );
  const activeAddonIds = draft.addons.filter((id) =>
    visibleAddons.some((a) => a.id === id)
  );

  const ingredientsSum = activeIngredientIds.reduce((sum, id) => {
    const ing = visibleIngredients.find((i) => i.id === id);
    return sum + (ing ? ing.price : 0);
  }, 0);
  const addonsSum = activeAddonIds.reduce((sum, id) => {
    const ad = visibleAddons.find((a) => a.id === id);
    return sum + (ad ? ad.price : 0);
  }, 0);

  const configuredDishPrice = sizeMeta.basePrice + ingredientsSum;
  const totalWithAddons = configuredDishPrice + addonsSum;
  const otherAppsEstimate =
    sizeMeta.otherAppPrice +
    Math.round(ingredientsSum * 1.4) +
    activeAddonIds.reduce((sum, id) => {
      const ad = visibleAddons.find((a) => a.id === id);
      return sum + (ad ? ad.otherAppPrice : 0);
    }, 0) +
    15;

  function triggerPourParticles(color: string, sourceEl?: HTMLElement | null) {
    if (reduceMotion || !plateVisible) return;
    let startOffset = 0;
    if (sourceEl && plateRef.current) {
      const sRect = sourceEl.getBoundingClientRect();
      const pRect = plateRef.current.getBoundingClientRect();
      startOffset =
        sRect.left + sRect.width / 2 - (pRect.left + pRect.width / 2);
    }
    const batch: PourParticle[] = Array.from({ length: 6 }, () => {
      particleIdRef.current += 1;
      return {
        id: particleIdRef.current,
        color,
        offsetX: startOffset * 0.35,
        targetX: (Math.random() - 0.5) * 46,
        targetY: (Math.random() - 0.5) * 32,
      };
    });
    setParticles((prev) => [...prev.slice(-12), ...batch]);
    window.setTimeout(() => {
      const ids = new Set(batch.map((b) => b.id));
      setParticles((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 750);
  }

  function toggleIngredient(
    id: string,
    e: React.MouseEvent<HTMLButtonElement>
  ) {
    if (isCooking) return;
    const ing = course.ingredients.find((i) => i.id === id);
    if (!ing) return;

    const alreadySelected = draft.ingredients.includes(id);
    if (!alreadySelected) {
      triggerPourParticles(ing.particleColor, e.currentTarget);
    }

    updateActiveDraft((prev) => {
      const nextIngs = alreadySelected
        ? prev.ingredients.filter((x) => x !== id)
        : [...prev.ingredients, id];
      return {
        ...prev,
        isCooked: false,
        addedFeedback: false,
        ingredients: nextIngs,
        hint:
          nextIngs.length === 0
            ? course.emptyHint
            : alreadySelected
              ? `${ing.name} removed`
              : `${ing.name} added to your ${course.tabLabel.toLowerCase()} plate`,
      };
    });
  }

  function toggleAddon(id: string, e: React.MouseEvent<HTMLButtonElement>) {
    const ad = course.addons.find((a) => a.id === id);
    if (!ad) return;

    const alreadySelected = draft.addons.includes(id);
    if (!alreadySelected && ad.placement === "bowl") {
      triggerPourParticles("#F5C032", e.currentTarget);
    }

    updateActiveDraft((prev) => {
      const nextAddons = alreadySelected
        ? prev.addons.filter((x) => x !== id)
        : [...prev.addons, id];
      return {
        ...prev,
        addedFeedback: false,
        addons: nextAddons,
        hint: alreadySelected
          ? `${ad.name} removed from banana leaf`
          : `${ad.fullName} placed around your ${course.tabLabel.toLowerCase()}`,
      };
    });
  }

  function handleCookOrAdd() {
    if (isCooking) return;

    if (!draft.isCooked) {
      if (activeIngredientIds.length === 0 && visibleIngredients.length > 0) {
        const firstIng = visibleIngredients[0];
        updateActiveDraft((prev) => ({
          ...prev,
          ingredients: [firstIng.id],
          hint: `${firstIng.name} added — ${activeMain.cookingButtonLabel.toLowerCase()}`,
        }));
      } else {
        updateActiveDraft((prev) => ({
          ...prev,
          hint: activeMain.cookingButtonLabel,
        }));
      }
      setIsCooking(true);
      const targetMeal = activeMeal;
      window.setTimeout(() => {
        setIsCooking(false);
        setDrafts((prev) => ({
          ...prev,
          [targetMeal]: {
            ...prev[targetMeal],
            isCooked: true,
            hint: MEAL_COURSES[targetMeal].cookedHint,
          },
        }));
      }, reduceMotion ? 0 : 850);
      return;
    }

    const ingLabel =
      activeIngredientIds.length > 0
        ? activeIngredientIds
            .map((id) => visibleIngredients.find((i) => i.id === id)?.name)
            .filter(Boolean)
            .join(", ")
        : "Classic Counter Recipe";

    const hasNonVegIngredient = activeIngredientIds.some((id) => {
      const ing = visibleIngredients.find((i) => i.id === id);
      return ing ? !ing.isVeg : false;
    });
    const mainIsVeg = !useNonVegMain && !hasNonVegIngredient;
    const baseTag = useNonVegMain ? "nv" : "veg";
    const configKey = `${course.id}-${baseTag}-${draft.size}-${[...activeIngredientIds].sort().join("-") || "base"}`;

    const mainItem: NetBiteMenuItem = {
      id: configKey,
      restaurant_id: BONDABITES_KITCHEN.id,
      name: `${activeMain.dishLabel} · ${sizeMeta.label}`,
      description: `${course.tabLabel} (${ingLabel}) · Exact Counter Price`,
      offline_price: configuredDishPrice,
      other_app_price:
        sizeMeta.otherAppPrice + Math.round(ingredientsSum * 1.4),
      is_veg: mainIsVeg,
      is_bestseller: true,
      image_url: activeMain.cookedImg,
    };

    const addonItems: NetBiteMenuItem[] = activeAddonIds
      .map((id) => visibleAddons.find((a) => a.id === id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((a) => ({
        id: `${course.id}-addon-${a.id}`,
        restaurant_id: BONDABITES_KITCHEN.id,
        name: a.fullName,
        description: `${course.tabLabel} banana leaf add-on`,
        offline_price: a.price,
        other_app_price: a.otherAppPrice,
        is_veg: a.isVeg,
        image_url: a.img,
      }));

    onAddConfiguredSnack(BONDABITES_KITCHEN, [mainItem, ...addonItems]);
    updateActiveDraft((prev) => ({ ...prev, addedFeedback: true }));
    onOpenCart();
  }

  const plateScale = draft.size === "S" ? 0.83 : draft.size === "L" ? 1.17 : 1;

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
    activeIngredientIds.some(
      (id) => visibleIngredients.find((i) => i.id === id)?.isVeg === false
    ) ||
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
              const hasItemsOnLeaf =
                d.ingredients.length > 0 || d.addons.length > 0;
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
                        title={s.portionNote || s.label}
                        onClick={() => {
                          updateActiveDraft((prev) => ({
                            ...prev,
                            size: sKey,
                            addedFeedback: false,
                            hint: `Size updated to ${s.label} (₹${s.basePrice} base)`,
                          }));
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

            {/* Ingredients / Fillings */}
            <div className="space-y-3 rounded-3xl border border-[#262626] bg-[#161616]/90 p-5">
              <div className="flex items-center gap-3">
                <h3 className="text-base font-bold italic text-white">
                  {dietMode === "veg"
                    ? "Pure Veg Toppings & Batter"
                    : course.ingredientsHeading}
                </h3>
                <div className="h-[2px] flex-1 rounded-full bg-gradient-to-r from-[#FF5A1F] to-[#FF5A1F]/10" />
              </div>

              <div
                className={`grid gap-2.5 sm:gap-3 ${
                  visibleIngredients.length <= 4
                    ? "grid-cols-4"
                    : "grid-cols-3 sm:grid-cols-5"
                }`}
              >
                {visibleIngredients.map((ing) => {
                  const active = activeIngredientIds.includes(ing.id);
                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={(e) => toggleIngredient(ing.id, e)}
                      className="group flex flex-col items-center gap-1.5 text-center transition active:scale-95"
                    >
                      <span
                        className={`relative grid aspect-square w-full max-w-[76px] place-items-center rounded-full border-2 bg-[#0D0D0D] p-1.5 transition ${
                          active
                            ? "border-[#FF5A1F] shadow-[0_0_18px_rgba(255,90,31,0.35)]"
                            : "border-[#262626] group-hover:border-white/30"
                        }`}
                      >
                        <Image width={76} height={76}
                          src={ing.img}
                          alt={ing.name}
                          className="h-full w-full rounded-full object-contain"
                        />
                        <DietBadge
                          isVeg={ing.isVeg}
                          size="xs"
                          className="absolute -left-0.5 -top-0.5"
                        />
                        {active && (
                          <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-[#FF5A1F] text-white shadow">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-semibold leading-tight text-white sm:text-xs">
                        {ing.name}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-[#FF5A1F]">
                        +₹{ing.price}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Plate Add-ons */}
            <div className="space-y-3 rounded-3xl border border-[#262626] bg-[#161616]/90 p-5">
              <div className="flex items-center gap-3">
                <h3 className="text-base font-bold italic text-white">
                  {dietMode === "veg"
                    ? "Pure Veg Sides & Chutneys"
                    : course.addonsHeading}
                </h3>
                <div className="h-[2px] flex-1 rounded-full bg-gradient-to-r from-[#FF5A1F] to-[#FF5A1F]/10" />
              </div>
              <p className="text-xs text-[#A1A1AA]">
                {dietMode === "veg"
                  ? "Select crispy pure-veg companions for your banana leaf"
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
                        <Image width={76} height={76}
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
                        ? draft.addedFeedback
                          ? "Added! View NetBite Cart"
                          : "Add to Cart"
                        : activeMain.cookButtonLabel}
                  </span>
                </span>

                <span className="inline-flex items-center gap-2 font-mono">
                  {addonsSum > 0 && (
                    <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">
                      +₹{addonsSum} sides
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
                    updateActiveDraft((prev) => ({
                      ...prev,
                      isCooked: false,
                      addedFeedback: false,
                      hint: `Adjust ${course.tabLabel.toLowerCase()} toppings anytime`,
                    }));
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

                <Image width={490} height={314}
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
                        {...plateImage(ad.plateImg, 112)}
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
                        {...plateImage(ad.plateImg, 112)}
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
                        {...plateImage(ad.plateImg, 112)}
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
                  className="absolute left-1/2 top-[41%] z-10 aspect-square w-[36%] -translate-x-1/2 -translate-y-1/2 transition-transform duration-200"
                  style={{ transform: `scale(${plateScale})` }}
                >
                  {activeIngredientIds.length > 0 && (
                    <>
                      <motion.img
                        key={`${course.id}-${useNonVegMain ? "nv" : "veg"}-raw`}
                        {...plateImage(activeMain.rawImg, 208)}
                        alt={activeMain.rawAlt}
                        initial={{ opacity: 0, scale: 0.55 }}
                        animate={
                          isCooking && plateVisible && !reduceMotion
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
                          isCooking && plateVisible && !reduceMotion
                            ? { repeat: Infinity, duration: 0.25 }
                            : { duration: 0.4 }
                        }
                        className="pointer-events-none absolute inset-0 h-full w-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.65)]"
                      />
                      {activeMain.rawImg !== activeMain.cookedImg && (
                        <motion.img
                          key={`${course.id}-${useNonVegMain ? "nv" : "veg"}-cooked`}
                          {...plateImage(activeMain.cookedImg, 208)}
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
                    </>
                  )}

                  {/* Flame Effect while cooking */}
                  {isCooking && plateVisible && !reduceMotion && (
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
                  {draft.isCooked && plateVisible && !reduceMotion && (
                    <div className="pointer-events-none absolute -top-10 left-0 right-0 z-30 flex justify-center gap-3">
                      {[0, 1, 2].map((idx) => (
                        <span
                          key={idx}
                          className="plate-steam h-10 w-5 rounded-full bg-white/30 blur-md"
                          style={{ animationDelay: `${idx * 0.65}s` }}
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
});

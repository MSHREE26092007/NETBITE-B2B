"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NetBiteMenuItem } from "@/lib/netbite-data";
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

export interface MealPlateDraft {
  size: SnackSizeId;
  isNonVegMain: boolean;
  ingredients: string[];
  addons: string[];
  isCooked: boolean;
  addedFeedback: boolean;
  hint: string;
}

export interface PlateItemDetail {
  id: string;
  name: string;
  price: number;
  isVeg: boolean;
  img: string;
}

export interface PlateAddonDetail extends PlateItemDetail {
  fullName: string;
  placement: "left" | "right" | "bowl";
  otherAppPrice: number;
  img: string;
}

export interface PlateSummarySnapshot {
  mealId: MealCategoryId;
  mealLabel: string;
  dietMode: DietPreference;
  baseDishLabel: string;
  basePrice: number;
  isNonVegMain: boolean;
  size: SnackSizeId;
  sizeLabel: string;
  portionNote?: string;
  isVegPlate: boolean;
  hasAnySelection: boolean;
  ingredients: PlateItemDetail[];
  addons: PlateAddonDetail[];
  isCooked: boolean;
  addedFeedback: boolean;
  hint: string;
  configuredDishPrice: number;
  addonsSum: number;
  totalWithAddons: number;
  otherAppsEstimate: number;
  cartItems: NetBiteMenuItem[];
}

export function createInitialPlateDraft(
  courseId: MealCategoryId
): MealPlateDraft {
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

function createInitialDrafts(): Record<MealCategoryId, MealPlateDraft> {
  return {
    snacks: createInitialPlateDraft("snacks"),
    breakfast: createInitialPlateDraft("breakfast"),
    meals: createInitialPlateDraft("meals"),
    lunch: createInitialPlateDraft("lunch"),
    dinner: createInitialPlateDraft("dinner"),
  };
}

export function buildPlateSummarySnapshot(params: {
  mealId: MealCategoryId;
  dietMode: DietPreference;
  draft: MealPlateDraft;
}): PlateSummarySnapshot {
  const course = MEAL_COURSES[params.mealId];
  const draft = params.draft;
  const useNonVegMain = params.dietMode === "veg" ? false : draft.isNonVegMain;
  const activeMain: MealCourseConfig | NonVegMainVariant = useNonVegMain
    ? course.nonVegVariant
    : course;
  const sizeMeta = activeMain.sizes[draft.size];

  const allowedAddons =
    params.dietMode === "veg"
      ? course.addons.filter((a) => a.isVeg)
      : course.addons;

  const ingredients: PlateItemDetail[] = [];

  const addons = draft.addons
    .map((id) => allowedAddons.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .map((a) => ({
      id: a.id,
      name: a.name,
      fullName: a.fullName,
      price: a.price,
      otherAppPrice: a.otherAppPrice,
      isVeg: a.isVeg,
      placement: a.placement,
      img: a.img,
    }));

  const addonsSum = addons.reduce((s, a) => s + a.price, 0);
  const configuredDishPrice = sizeMeta.basePrice;
  const totalWithAddons = configuredDishPrice + addonsSum;
  const otherAppsEstimate =
    sizeMeta.otherAppPrice +
    addons.reduce((s, a) => s + a.otherAppPrice, 0) +
    15;

  const isVegPlate = !useNonVegMain && addons.every((a) => a.isVeg);

  const mainIsVeg = !useNonVegMain;
  const baseTag = useNonVegMain ? "nv" : "veg";
  const configKey = `${course.id}-${baseTag}-${draft.size}-base`;

  const mainItem: NetBiteMenuItem = {
    id: configKey,
    restaurant_id: BONDABITES_KITCHEN.id,
    name: `${activeMain.dishLabel} · ${sizeMeta.label}`,
    description: `${course.tabLabel} · Exact Counter Price`,
    offline_price: configuredDishPrice,
    other_app_price: sizeMeta.otherAppPrice,
    is_veg: mainIsVeg,
    is_bestseller: true,
    image_url: activeMain.cookedImg,
  };

  const addonItems: NetBiteMenuItem[] = addons.map((a) => ({
    id: `${course.id}-addon-${a.id}`,
    restaurant_id: BONDABITES_KITCHEN.id,
    name: a.fullName,
    description: `${course.tabLabel} banana leaf add-on`,
    offline_price: a.price,
    other_app_price: a.otherAppPrice,
    is_veg: a.isVeg,
    image_url: a.img,
  }));

  return {
    mealId: params.mealId,
    mealLabel: course.tabLabel,
    dietMode: params.dietMode,
    baseDishLabel: activeMain.dishLabel,
    basePrice: sizeMeta.basePrice,
    isNonVegMain: useNonVegMain,
    size: draft.size,
    sizeLabel: sizeMeta.label,
    portionNote: sizeMeta.portionNote,
    isVegPlate,
    hasAnySelection:
      ingredients.length > 0 || addons.length > 0 || useNonVegMain || draft.isCooked,
    ingredients,
    addons,
    isCooked: draft.isCooked,
    addedFeedback: draft.addedFeedback,
    hint: draft.hint,
    configuredDishPrice,
    addonsSum,
    totalWithAddons,
    otherAppsEstimate,
    cartItems: [mainItem, ...addonItems],
  };
}

interface PlateStoreState {
  activeMeal: MealCategoryId;
  dietMode: DietPreference;
  drafts: Record<MealCategoryId, MealPlateDraft>;
  setActiveMeal: (meal: MealCategoryId) => void;
  setDietMode: (mode: DietPreference) => void;
  setBaseStyle: (nextIsNonVeg: boolean, meal?: MealCategoryId) => void;
  setSize: (size: SnackSizeId, meal?: MealCategoryId) => void;
  setIngredientSelected: (
    id: string,
    selected: boolean,
    meal?: MealCategoryId
  ) => void;
  toggleIngredient: (id: string, meal?: MealCategoryId) => void;
  setAddonSelected: (
    id: string,
    selected: boolean,
    meal?: MealCategoryId
  ) => void;
  toggleAddon: (id: string, meal?: MealCategoryId) => void;
  updateDraftHint: (hint: string, meal?: MealCategoryId) => void;
  markCooked: (meal?: MealCategoryId) => void;
  unCook: (meal?: MealCategoryId, hint?: string) => void;
  setAddedFeedback: (added: boolean, meal?: MealCategoryId) => void;
  resetPlate: (meal?: MealCategoryId) => void;
}

export const usePlateStore = create<PlateStoreState>()(
  persist(
    (set, get) => ({
      activeMeal: "snacks",
      dietMode: "all",
      drafts: createInitialDrafts(),
      setActiveMeal: (meal) => set({ activeMeal: meal }),
      setDietMode: (nextMode) => {
        const state = get();
        if (nextMode === state.dietMode) return;
        const updated = { ...state.drafts };
        for (const mealId of MEAL_COURSE_ORDER) {
          const c = MEAL_COURSES[mealId];
          const d = state.drafts[mealId];
          if (nextMode === "veg") {
            const vegAddonIds = d.addons.filter(
              (id) => c.addons.find((a) => a.id === id)?.isVeg !== false
            );
            const changed =
              d.isNonVegMain ||
              vegAddonIds.length !== d.addons.length;
            updated[mealId] = {
              ...d,
              isNonVegMain: false,
              ingredients: [],
              addons: vegAddonIds,
              isCooked: changed ? false : d.isCooked,
              addedFeedback: changed ? false : d.addedFeedback,
              hint: changed ? `Pure Veg ${c.dishLabel} selected` : d.hint,
            };
          } else if (nextMode === "nonveg") {
            updated[mealId] = {
              ...d,
              isNonVegMain: true,
              ingredients: [],
              isCooked: d.isNonVegMain ? d.isCooked : false,
              addedFeedback: d.isNonVegMain ? d.addedFeedback : false,
              hint: `${c.nonVegVariant.dishLabel} special active`,
            };
          }
        }
        set({ dietMode: nextMode, drafts: updated });
      },
      setBaseStyle: (nextIsNonVeg, meal) => {
        const targetMeal = meal ?? get().activeMeal;
        const course = MEAL_COURSES[targetMeal];
        const nextDiet =
          nextIsNonVeg && get().dietMode === "veg"
            ? "all"
            : !nextIsNonVeg && get().dietMode === "nonveg"
              ? "all"
              : get().dietMode;
        const nextTarget = nextIsNonVeg ? course.nonVegVariant : course;
        set((state) => {
          const prev = state.drafts[targetMeal];
          return {
            dietMode: nextDiet,
            drafts: {
              ...state.drafts,
              [targetMeal]: {
                ...prev,
                isNonVegMain: nextIsNonVeg,
                isCooked: false,
                addedFeedback: false,
                hint: `Switched base to ${nextTarget.dishLabel} (₹${nextTarget.sizes[prev.size].basePrice})`,
              },
            },
          };
        });
      },
      setSize: (size, meal) => {
        const targetMeal = meal ?? get().activeMeal;
        const course = MEAL_COURSES[targetMeal];
        set((state) => {
          const prev = state.drafts[targetMeal];
          const useNonVeg = state.dietMode !== "veg" && prev.isNonVegMain;
          const activeMain = useNonVeg ? course.nonVegVariant : course;
          const meta = activeMain.sizes[size];
          return {
            drafts: {
              ...state.drafts,
              [targetMeal]: {
                ...prev,
                size,
                addedFeedback: false,
                hint: `Size updated to ${meta.label} (₹${meta.basePrice} base)`,
              },
            },
          };
        });
      },
      setIngredientSelected: () => {
        // Ingredient-level customization removed; dishes/sides are added via addons.
      },
      toggleIngredient: () => {
        // Ingredient-level customization removed; dishes/sides are added via addons.
      },
      setAddonSelected: (id, selected, meal) => {
        const targetMeal = meal ?? get().activeMeal;
        const course = MEAL_COURSES[targetMeal];
        const ad = course.addons.find((a) => a.id === id);
        if (!ad) return;
        set((state) => {
          const prev = state.drafts[targetMeal];
          const has = prev.addons.includes(id);
          if (has === selected) return state;
          const nextAddons = selected
            ? [...prev.addons, id]
            : prev.addons.filter((x) => x !== id);
          const nextDiet =
            selected && !ad.isVeg && state.dietMode === "veg"
              ? "all"
              : state.dietMode;
          return {
            dietMode: nextDiet,
            drafts: {
              ...state.drafts,
              [targetMeal]: {
                ...prev,
                addedFeedback: false,
                addons: nextAddons,
                hint: selected
                  ? `${ad.fullName} added around your banana leaf`
                  : `${ad.name} removed from banana leaf`,
              },
            },
          };
        });
      },
      toggleAddon: (id, meal) => {
        const targetMeal = meal ?? get().activeMeal;
        const prev = get().drafts[targetMeal];
        get().setAddonSelected(id, !prev.addons.includes(id), targetMeal);
      },
      updateDraftHint: (hint, meal) => {
        const targetMeal = meal ?? get().activeMeal;
        set((state) => ({
          drafts: {
            ...state.drafts,
            [targetMeal]: {
              ...state.drafts[targetMeal],
              hint,
            },
          },
        }));
      },
      markCooked: (meal) => {
        const targetMeal = meal ?? get().activeMeal;
        set((state) => ({
          drafts: {
            ...state.drafts,
            [targetMeal]: {
              ...state.drafts[targetMeal],
              isCooked: true,
              hint: MEAL_COURSES[targetMeal].cookedHint,
            },
          },
        }));
      },
      unCook: (meal, hint) => {
        const targetMeal = meal ?? get().activeMeal;
        set((state) => ({
          drafts: {
            ...state.drafts,
            [targetMeal]: {
              ...state.drafts[targetMeal],
              isCooked: false,
              addedFeedback: false,
              hint:
                hint ??
                `Add or adjust ${MEAL_COURSES[targetMeal].tabLabel.toLowerCase()} dishes anytime`,
            },
          },
        }));
      },
      setAddedFeedback: (added, meal) => {
        const targetMeal = meal ?? get().activeMeal;
        set((state) => ({
          drafts: {
            ...state.drafts,
            [targetMeal]: {
              ...state.drafts[targetMeal],
              addedFeedback: added,
            },
          },
        }));
      },
      resetPlate: (meal) => {
        const targetMeal = meal ?? get().activeMeal;
        set((state) => ({
          drafts: {
            ...state.drafts,
            [targetMeal]: createInitialPlateDraft(targetMeal),
          },
        }));
      },
    }),
    { name: "netbite-plate-v1" }
  )
);

export function getActivePlateSummary(): PlateSummarySnapshot {
  const state = usePlateStore.getState();
  return buildPlateSummarySnapshot({
    mealId: state.activeMeal,
    dietMode: state.dietMode,
    draft: state.drafts[state.activeMeal],
  });
}

export function getAllNonEmptyPlateSummaries(): PlateSummarySnapshot[] {
  const state = usePlateStore.getState();
  return MEAL_COURSE_ORDER.map((mealId) =>
    buildPlateSummarySnapshot({
      mealId,
      dietMode: state.dietMode,
      draft: state.drafts[mealId],
    })
  ).filter((p) => p.hasAnySelection || p.mealId === state.activeMeal);
}

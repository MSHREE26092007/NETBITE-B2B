"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChefHat,
  FileJson,
  LayoutDashboard,
  Plus,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { SupabaseAuthCard } from "@/components/SupabaseAuthCard";
import {
  CHENNAI_AREAS,
  type ChennaiArea,
  createPartnerRestaurantWithMenu,
  createSupabaseBrowserClient,
  getPartnerUser,
  isSupabaseConfigured,
} from "@/lib/supabase";

interface DraftMenuItem {
  localId: string;
  name: string;
  category: string;
  offline_price: number;
  is_veg: boolean;
}

interface OnboardingDraft {
  name: string;
  area: ChennaiArea;
  cuisine: string;
  fssai_number: string;
  upi_id: string;
  phone: string;
  menuItems: DraftMenuItem[];
}

const DRAFT_STORAGE_KEY = "netbite_onboarding_draft_v1";

const CUISINE_PRESETS = [
  "Biryani",
  "Shawarma",
  "South Indian Tiffin",
  "Burgers",
  "Momos",
  "Cold Coffee",
];

const SAMPLE_JSON_MENU = JSON.stringify(
  [
    {
      name: "Chennai Chicken Dum Biryani",
      category: "Biryani",
      offline_price: 240,
      is_veg: false,
    },
    {
      name: "Madras Chicken 65 (Boneless)",
      category: "Starters",
      offline_price: 180,
      is_veg: false,
    },
    {
      name: "Ghee Podi Masala Dosa",
      category: "South Indian Tiffin",
      offline_price: 105,
      is_veg: true,
    },
    {
      name: "Degree Filter Kaapi (250ml)",
      category: "Beverages",
      offline_price: 60,
      is_veg: true,
    },
  ],
  null,
  2
);

const SPRING_STEP = {
  type: "spring" as const,
  stiffness: 320,
  damping: 28,
  mass: 0.7,
};

function makeLocalId() {
  return `item-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function parseBulkMenuInput(raw: string): {
  items: DraftMenuItem[];
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { items: [], error: "Paste JSON array or comma-separated lines first." };
  }

  // Attempt JSON array parse first when text starts with [ or {
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const out: DraftMenuItem[] = [];
      for (let i = 0; i < arr.length; i++) {
        const entry = arr[i] as Record<string, unknown>;
        const name = String(entry?.name ?? "").trim();
        const price = Number(entry?.offline_price ?? entry?.price ?? 0);
        if (!name || !Number.isFinite(price) || price <= 0) {
          return {
            items: [],
            error: `Row ${i + 1} needs a valid "name" and positive "offline_price".`,
          };
        }
        out.push({
          localId: makeLocalId(),
          name,
          category: String(entry?.category ?? "Mains").trim() || "Mains",
          offline_price: Math.round(price * 100) / 100,
          is_veg: Boolean(entry?.is_veg),
        });
      }
      return { items: out, error: null };
    } catch {
      return {
        items: [],
        error:
          'Invalid JSON syntax. Example: [{"name":"Ghee Roast","category":"Tiffin","offline_price":105,"is_veg":true}]',
      };
    }
  }

  // Fallback CSV / Pipe-delimited parser: Name, Category, Price, Veg/Non-Veg
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items: DraftMenuItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const sep = lines[i].includes("|") ? "|" : ",";
    const cols = lines[i].split(sep).map((c) => c.trim());
    if (cols.length < 2) {
      return {
        items: [],
        error: `Line ${i + 1}: expected "Dish Name, Category, Price, veg/non-veg".`,
      };
    }
    const name = cols[0];
    const hasCategory = cols.length >= 3 && Number.isNaN(Number(cols[1]));
    const category = hasCategory ? cols[1] || "Mains" : "Mains";
    const priceCol = hasCategory ? cols[2] : cols[1];
    const vegCol = (hasCategory ? cols[3] : cols[2]) ?? "";
    const price = Number(priceCol?.replace(/[^\d.]/g, ""));
    if (!name || !Number.isFinite(price) || price <= 0) {
      return {
        items: [],
        error: `Line ${i + 1}: invalid dish name or offline price.`,
      };
    }
    const isVeg =
      vegCol.toLowerCase() === "true" ||
      (vegCol.toLowerCase().includes("veg") &&
        !vegCol.toLowerCase().includes("non"));

    items.push({
      localId: makeLocalId(),
      name,
      category,
      offline_price: Math.round(price * 100) / 100,
      is_veg: isVeg,
    });
  }

  return { items, error: null };
}

export default function PartnerOnboardingPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  // Outlet form state
  const [name, setName] = useState("");
  const [area, setArea] = useState<ChennaiArea>("OMR");
  const [cuisine, setCuisine] = useState("Biryani");
  const [phone, setPhone] = useState("");
  const [fssai, setFssai] = useState("");
  const [upiId, setUpiId] = useState("");

  // Menu builder state
  const [menuTab, setMenuTab] = useState<"single" | "bulk">("single");
  const [menuItems, setMenuItems] = useState<DraftMenuItem[]>([]);
  const [dishName, setDishName] = useState("");
  const [dishCategory, setDishCategory] = useState("Mains");
  const [dishPrice, setDishPrice] = useState("");
  const [dishVeg, setDishVeg] = useState(false);

  // Bulk JSON / CSV & Gemini AI Menu Digitizer state
  const [bulkRaw, setBulkRaw] = useState("");
  const [bulkPreview, setBulkPreview] = useState<DraftMenuItem[] | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [importFlash, setImportFlash] = useState<string | null>(null);
  const [aiExtracting, setAiExtracting] = useState(false);
  const [menuPhotoName, setMenuPhotoName] = useState<string | null>(null);
  const [menuPhotoBase64, setMenuPhotoBase64] = useState<string | null>(null);
  const [menuPhotoMime, setMenuPhotoMime] = useState<string | null>(null);

  // Flow validation & submission
  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [createdMode, setCreatedMode] = useState<"supabase" | "sandbox" | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setSupabaseConfigured(isSupabaseConfigured());
      try {
        const saved = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
        if (saved) {
          const d = JSON.parse(saved) as Partial<OnboardingDraft>;
          if (d.name) setName(d.name);
          if (d.area && CHENNAI_AREAS.includes(d.area)) setArea(d.area);
          if (d.cuisine) setCuisine(d.cuisine);
          if (d.phone) setPhone(d.phone);
          if (d.fssai_number) setFssai(d.fssai_number);
          if (d.upi_id) setUpiId(d.upi_id);
          if (Array.isArray(d.menuItems)) setMenuItems(d.menuItems);
        }
      } catch {
        // Ignore draft restore issues
      }
    });
    void getPartnerUser().then(({ user }) => {
      if (!cancelled) {
        setUserEmail(user?.email ?? user?.phone ?? null);
      }
    });
    const supabase = createSupabaseBrowserClient();
    const sub = supabase?.auth.onAuthStateChange((_evt, session) => {
      const u = session?.user;
      setUserEmail(u?.email ?? u?.phone ?? null);
    }).data.subscription;

    return () => {
      cancelled = true;
      sub?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    try {
      const draft: OnboardingDraft = {
        name,
        area,
        cuisine,
        fssai_number: fssai,
        upi_id: upiId,
        phone,
        menuItems,
      };
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage error
    }
  }, [name, area, cuisine, fssai, upiId, phone, menuItems]);

  function validateStep1(): boolean {
    if (name.trim().length < 2) {
      setStepError("Enter your restaurant or kitchen name.");
      return false;
    }
    if (cuisine.trim().length < 2) {
      setStepError("Specify your primary cuisine category.");
      return false;
    }
    if (phone.replace(/\D/g, "").length < 10) {
      setStepError("Enter a valid 10-digit WhatsApp / contact phone number.");
      return false;
    }
    if (!/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())) {
      setStepError(
        "Enter a valid UPI ID (e.g., mykitchen@okicici or 9840012345@ybl) for zero-commission payouts."
      );
      return false;
    }
    setStepError(null);
    return true;
  }

  function handleAddSingleItem(e: React.FormEvent) {
    e.preventDefault();
    const price = Number(dishPrice);
    if (!dishName.trim() || !Number.isFinite(price) || price <= 0) {
      setStepError("Enter a dish name and exact offline price greater than ₹0.");
      return;
    }
    setStepError(null);
    setMenuItems((prev) => [
      {
        localId: makeLocalId(),
        name: dishName.trim(),
        category: dishCategory.trim() || "Mains",
        offline_price: Math.round(price * 100) / 100,
        is_veg: dishVeg,
      },
      ...prev,
    ]);
    setDishName("");
    setDishPrice("");
  }

  function handleParseBulk() {
    setImportFlash(null);
    const { items, error } = parseBulkMenuInput(bulkRaw);
    setBulkError(error);
    setBulkPreview(error ? null : items);
  }

  function handleMenuPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setBulkError("Upload a PNG, JPG, or WEBP photo of your menu card.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setBulkError("Menu card image must be under 4 MB.");
      return;
    }
    setBulkError(null);
    setMenuPhotoName(file.name);
    setMenuPhotoMime(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const base64 = res.includes(",") ? res.split(",")[1] : res;
      setMenuPhotoBase64(base64);
    };
    reader.readAsDataURL(file);
  }

  async function handleExtractWithGemini() {
    if (aiExtracting) return;
    if (!bulkRaw.trim() && !menuPhotoBase64) {
      setBulkError("Upload a menu photo or paste raw dish text for Gemini AI to extract.");
      return;
    }
    setImportFlash(null);
    setBulkError(null);
    setAiExtracting(true);
    try {
      const res = await fetch("/api/gemini/menu-parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: bulkRaw.trim() || undefined,
          imageBase64: menuPhotoBase64 || undefined,
          mimeType: menuPhotoMime || undefined,
        }),
      });
      const data = (await res.json()) as {
        items?: Array<{
          name: string;
          category: string;
          offline_price: number;
          is_veg: boolean;
        }>;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.items)) {
        setBulkError(data.error ?? "Gemini menu extraction failed.");
        return;
      }
      const mapped: DraftMenuItem[] = data.items.map((it) => ({
        localId: makeLocalId(),
        name: it.name,
        category: it.category || "Mains",
        offline_price: Number(it.offline_price),
        is_veg: Boolean(it.is_veg),
      }));
      setBulkPreview(mapped);
    } catch {
      setBulkError("Could not reach Gemini AI menu extractor.");
    } finally {
      setAiExtracting(false);
    }
  }

  function goToStep(nextStep: 1 | 2 | 3) {
    setStepError(null);
    setStep(nextStep);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function handleConfirmBulkImport() {
    if (!bulkPreview || bulkPreview.length === 0) return;
    setMenuItems((prev) => [...bulkPreview, ...prev]);
    const count = bulkPreview.length;
    setBulkPreview(null);
    setBulkRaw("");
    setBulkError(null);
    setStepError(null);
    setImportFlash(
      `Imported ${count} offline-priced ${count === 1 ? "item" : "items"} into your menu.`
    );
  }

  function handleNextFromStep2() {
    if (menuItems.length === 0) {
      setStepError("Add at least 1 dish or import a JSON menu to continue.");
      return;
    }
    goToStep(3);
  }

  async function handlePublish() {
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (menuItems.length === 0) {
      setStep(2);
      setStepError("Add at least 1 menu item.");
      return;
    }

    setSubmitting(true);
    setStepError(null);
    try {
      const result = await createPartnerRestaurantWithMenu({
        name,
        area,
        cuisine,
        fssai_number: fssai,
        upi_id: upiId,
        phone,
        menuItems: menuItems.map((m) => ({
          name: m.name,
          category: m.category,
          offline_price: m.offline_price,
          is_veg: m.is_veg,
          is_available: true,
        })),
      });

      try {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }

      // ── Zoho CRM sync (fire-and-forget via vendor server-side API route) ──
      fetch("/api/zoho/sync-restaurant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: result.restaurant.id,
          name: result.restaurant.name,
          area: result.restaurant.area,
          cuisine: result.restaurant.cuisine,
          phone: result.restaurant.phone,
          fssai_number: result.restaurant.fssai_number,
          upi_id: result.restaurant.upi_id,
        }),
      }).catch((err) =>
        console.warn("[onboarding] Zoho restaurant sync failed:", err)
      );

      setCreatedId(result.restaurant.id);
      setCreatedMode(result.mode);
    } catch (err) {
      setStepError(
        err instanceof Error ? err.message : "Failed to publish restaurant."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-white">
      {/* Sticky Dark Glassmorphic Partner Header */}
      <header className="sticky top-0 z-40 border-b border-[#262626] bg-[#0D0D0D]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#262626] bg-[#161616] px-2.5 py-1.5 text-xs font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B] hover:text-white sm:px-3"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden min-[400px]:inline">Kitchen Portal</span>
              <span className="min-[400px]:hidden">Back</span>
            </Link>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-base font-bold tracking-tight">
                Net<span className="text-[#B8FF3B]">Bite</span>
              </span>
              <span className="rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#B8FF3B]">
                Partner Onboarding · 0% Commission
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {supabaseConfigured && !userEmail ? (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B8FF3B]/40 bg-[#B8FF3B]/10 px-3 py-1.5 text-xs font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/20"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Sign In to Kitchen
              </Link>
            ) : (
              <span className="hidden rounded-full border border-[#262626] bg-[#161616] px-3 py-1.5 font-mono text-[11px] text-[#A1A1AA] sm:inline-flex">
                {userEmail ? `Signed in: ${userEmail}` : "Local Preview Mode · Ready"}
              </span>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#161616] px-3.5 py-1.5 text-xs font-bold text-white ring-1 ring-[#262626] transition hover:ring-[#B8FF3B]"
            >
              <LayoutDashboard className="h-3.5 w-3.5 text-[#B8FF3B]" />
              Kitchen Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {/* Hero Intro */}
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A1F]/40 bg-[#FF5A1F]/15 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF5A1F]">
              <Store className="h-3.5 w-3.5" />
              Zero Commission Kitchen Onboarding
            </span>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              List Your Offline Menu.{" "}
              <span className="text-[#B8FF3B]">Keep 100%.</span>
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#A1A1AA]">
              Customers pay your exact dine-in counter rates + a flat ₹15 NetBite fee.
              Direct instant payouts straight to your UPI ID.
            </p>
          </div>
          <div className="rounded-2xl border border-[#262626] bg-[#161616] px-4 py-3 font-mono text-xs">
            <div className="text-[#A1A1AA]">PLATFORM CUT</div>
            <div className="mt-0.5 text-lg font-bold text-[#B8FF3B]">0% FOREVER</div>
          </div>
        </div>

        {/* Success Celebration Screen */}
        {createdId ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={SPRING_STEP}
            className="rounded-3xl border-2 border-[#B8FF3B] bg-[#161616] p-8 text-center shadow-[0_0_48px_rgba(184,255,59,0.18)]"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#B8FF3B]/15 text-[#B8FF3B]">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <span className="mt-4 inline-block rounded-full bg-[#B8FF3B] px-3 py-1 font-mono text-[11px] font-bold uppercase text-[#0D0D0D]">
              {createdMode === "supabase"
                ? "Saved to Supabase Postgres"
                : "Live in Local Preview Sandbox"}
            </span>
            <h2 className="mt-3 text-2xl font-bold sm:text-3xl">
              {name} is Live in {area}!
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[#A1A1AA]">
              {menuItems.length} offline-priced items published at ₹0 markup. Direct
              payouts configured for <span className="font-mono text-white">{upiId}</span>.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={`/?restaurantId=${encodeURIComponent(createdId)}`}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-6 py-3.5 text-sm font-bold text-[#0D0D0D] shadow-[0_0_28px_rgba(184,255,59,0.3)] transition hover:brightness-105"
              >
                Open Live Kitchen Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href={process.env.NEXT_PUBLIC_CUSTOMER_URL ?? "http://localhost:3000"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-5 py-3.5 text-sm font-bold text-white transition hover:border-[#B8FF3B]"
              >
                Inspect on Customer Site ↗
              </a>
            </div>
          </motion.div>
        ) : (
          <>
            {/* Step Progress Indicator */}
            <div className="mb-8 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { num: 1 as const, label: "Outlet & UPI Payout" },
                { num: 2 as const, label: "Offline Menu / JSON" },
                { num: 3 as const, label: "Review & Go Live" },
              ].map((s) => {
                const active = step === s.num;
                const done = step > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => {
                      if (s.num < step) goToStep(s.num);
                    }}
                    className={`flex flex-col items-start gap-1.5 rounded-2xl border p-2.5 text-left transition sm:flex-row sm:items-center sm:gap-2.5 sm:p-3.5 ${
                      active
                        ? "border-[#B8FF3B] bg-[#B8FF3B]/10 text-white"
                        : done
                          ? "border-[#B8FF3B]/40 bg-[#161616] text-[#B8FF3B]"
                          : "border-[#262626] bg-[#161616]/60 text-[#A1A1AA]"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-xl font-mono text-[11px] font-bold sm:h-7 sm:w-7 sm:text-xs ${
                        active
                          ? "bg-[#B8FF3B] text-[#0D0D0D]"
                          : done
                            ? "bg-[#B8FF3B]/20 text-[#B8FF3B]"
                            : "bg-[#0D0D0D] text-[#A1A1AA]"
                      }`}
                    >
                      {done ? <Check className="h-3.5 w-3.5" /> : `0${s.num}`}
                    </span>
                    <span className="text-[11px] font-bold leading-tight sm:text-sm">
                      {s.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {stepError && (
              <div className="mb-5 flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{stepError}</span>
              </div>
            )}

            <AnimatePresence mode="wait">
              {/* STEP 1: Outlet Info & UPI */}
              {step === 1 && (
                <motion.div
                  key="step-1"
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={SPRING_STEP}
                  style={{ willChange: "transform, opacity" }}
                  className="rounded-3xl border border-[#262626] bg-[#161616] p-6 sm:p-8"
                >
                  <h2 className="text-xl font-bold">Step 1 · Outlet & Payout Setup</h2>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Register your Chennai kitchen and link your direct UPI payout ID.
                  </p>

                  <div className="mt-6 grid gap-5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block font-mono text-xs uppercase text-[#A1A1AA]">
                        Restaurant / Cloud Kitchen Name *
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Buhari Heritage Kitchen Velachery"
                        className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 text-sm text-white placeholder:text-[#A1A1AA]/50 outline-none focus:border-[#B8FF3B]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-2 block font-mono text-xs uppercase text-[#A1A1AA]">
                        Chennai Corridor Area *
                      </label>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {CHENNAI_AREAS.map((zone) => {
                          const selected = area === zone;
                          return (
                            <button
                              key={zone}
                              type="button"
                              onClick={() => setArea(zone)}
                              className={`rounded-2xl border py-3 font-mono text-xs font-bold transition ${
                                selected
                                  ? "border-[#B8FF3B] bg-[#B8FF3B] text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)]"
                                  : "border-[#262626] bg-[#0D0D0D] text-[#A1A1AA] hover:border-white/30 hover:text-white"
                              }`}
                            >
                              {zone}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block font-mono text-xs uppercase text-[#A1A1AA]">
                        Primary Cuisine *
                      </label>
                      <select
                        value={CUISINE_PRESETS.includes(cuisine) ? cuisine : "Custom"}
                        onChange={(e) => {
                          if (e.target.value === "Custom") {
                            setCuisine(""); // reveals custom text input
                          } else {
                            setCuisine(e.target.value);
                          }
                        }}
                        className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 text-sm text-white outline-none focus:border-[#B8FF3B]"
                      >
                        {CUISINE_PRESETS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        <option value="Custom">Other (Enter Below)</option>
                      </select>
                      {!CUISINE_PRESETS.includes(cuisine) && (
                        <input
                          type="text"
                          value={cuisine}
                          onChange={(e) => setCuisine(e.target.value)}
                          placeholder="e.g. Chettinad Meals"
                          className="mt-2 w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-2.5 text-sm text-white outline-none focus:border-[#B8FF3B]"
                        />
                      )}
                    </div>

                    <div>
                      <label className="mb-1.5 block font-mono text-xs uppercase text-[#A1A1AA]">
                        Owner Phone / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98400 12345"
                        className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 text-sm text-white placeholder:text-[#A1A1AA]/50 outline-none focus:border-[#B8FF3B]"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block font-mono text-xs uppercase text-[#A1A1AA]">
                        FSSAI Registration Number
                      </label>
                      <input
                        type="text"
                        value={fssai}
                        onChange={(e) => setFssai(e.target.value)}
                        placeholder="14-digit FSSAI ID (optional)"
                        className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3 font-mono text-sm text-white placeholder:text-[#A1A1AA]/50 outline-none focus:border-[#B8FF3B]"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 flex items-center justify-between font-mono text-xs uppercase text-[#B8FF3B]">
                        <span>Merchant UPI ID *</span>
                        <span className="text-[10px]">0% COMMISSION PAYOUT</span>
                      </label>
                      <div className="relative">
                        <Wallet className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#B8FF3B]" />
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder="kitchen@okicici"
                          className="w-full rounded-2xl border border-[#B8FF3B]/40 bg-[#0D0D0D] py-3 pl-11 pr-4 font-mono text-sm text-white placeholder:text-[#A1A1AA]/50 outline-none focus:border-[#B8FF3B]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (validateStep1()) goToStep(2);
                      }}
                      className="inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-6 py-3.5 text-sm font-bold text-[#0D0D0D] shadow-[0_0_24px_rgba(184,255,59,0.28)] transition hover:brightness-105"
                    >
                      Continue to Offline Menu Builder
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              )}

              {/* STEP 2: Offline Menu Builder + Bulk JSON Importer */}
              {step === 2 && (
                <motion.div
                  key="step-2"
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={SPRING_STEP}
                  style={{ willChange: "transform, opacity" }}
                  className="space-y-6"
                >
                  <div className="rounded-3xl border border-[#262626] bg-[#161616] p-6 sm:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262626] pb-5">
                      <div>
                        <h2 className="text-xl font-bold">
                          Step 2 · Build Your Offline Menu
                        </h2>
                        <p className="mt-1 text-xs text-[#A1A1AA]">
                          Enter exact dine-in counter rates — no aggregator markup allowed.
                        </p>
                      </div>

                      {/* Switch between Single Builder & Bulk JSON Importer */}
                      <div className="inline-flex rounded-2xl border border-[#262626] bg-[#0D0D0D] p-1">
                        <button
                          type="button"
                          onClick={() => setMenuTab("single")}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            menuTab === "single"
                              ? "bg-[#B8FF3B] text-[#0D0D0D]"
                              : "text-[#A1A1AA] hover:text-white"
                          }`}
                        >
                          <ChefHat className="h-3.5 w-3.5" />
                          Single Dish Builder
                        </button>
                        <button
                          type="button"
                          onClick={() => setMenuTab("bulk")}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            menuTab === "bulk"
                              ? "bg-[#B8FF3B] text-[#0D0D0D]"
                              : "text-[#A1A1AA] hover:text-white"
                          }`}
                        >
                          <FileJson className="h-3.5 w-3.5" />
                          Bulk Paste / JSON Menu Importer
                        </button>
                      </div>
                    </div>

                    {importFlash && (
                      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/10 px-4 py-2.5 text-xs font-bold text-[#B8FF3B]">
                        <CheckCircle2 className="h-4 w-4" />
                        {importFlash}
                      </div>
                    )}

                    {menuTab === "single" ? (
                      <form
                        onSubmit={handleAddSingleItem}
                        className="mt-6 grid gap-4 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-5">
                          <label className="mb-1.5 block font-mono text-[11px] uppercase text-[#A1A1AA]">
                            Dish Name *
                          </label>
                          <input
                            type="text"
                            value={dishName}
                            onChange={(e) => setDishName(e.target.value)}
                            placeholder="e.g. Chicken Dum Biryani"
                            className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#B8FF3B]"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="mb-1.5 block font-mono text-[11px] uppercase text-[#A1A1AA]">
                            Category
                          </label>
                          <input
                            type="text"
                            value={dishCategory}
                            onChange={(e) => setDishCategory(e.target.value)}
                            placeholder="Mains"
                            className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#B8FF3B]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1.5 block font-mono text-[11px] uppercase text-[#B8FF3B]">
                            Offline ₹ *
                          </label>
                          <input
                            type="number"
                            min={1}
                            step="1"
                            value={dishPrice}
                            onChange={(e) => setDishPrice(e.target.value)}
                            placeholder="240"
                            className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#B8FF3B]"
                          />
                        </div>

                        <div className="flex flex-col justify-end sm:col-span-2">
                          <button
                            type="button"
                            onClick={() => setDishVeg((v) => !v)}
                            className={`flex h-[42px] items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-bold transition ${
                              dishVeg
                                ? "border-[#B8FF3B] bg-[#B8FF3B]/15 text-[#B8FF3B]"
                                : "border-[#FF5A1F] bg-[#FF5A1F]/15 text-[#FF5A1F]"
                            }`}
                          >
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                dishVeg ? "bg-[#B8FF3B]" : "bg-[#FF5A1F]"
                              }`}
                            />
                            {dishVeg ? "Pure Veg" : "Non-Veg"}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-12">
                          <p className="font-mono text-[11px] text-[#A1A1AA]">
                            {Number(dishPrice) > 0
                              ? `Counter rate ₹${Number(dishPrice)} → ~30% cheaper than standard apps (~₹${Math.round(Number(dishPrice) * 1.32)})`
                              : "Price verified directly against dine-in menu card."}
                          </p>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#B8FF3B] px-5 py-2.5 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105"
                          >
                            <Plus className="h-4 w-4" />
                            Add Dish to Menu
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="mt-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-[#A1A1AA]">
                            Upload a <span className="font-mono text-white">menu card photo</span> or paste{" "}
                            <span className="font-mono text-white">
                              JSON / CSV / WhatsApp menu text
                            </span>{" "}
                            — parse instantly or extract with Gemini AI.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="cursor-pointer rounded-xl border border-[#B8FF3B]/45 bg-[#B8FF3B]/10 px-3 py-1.5 font-mono text-[11px] font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/20">
                              {menuPhotoName ? `Photo: ${menuPhotoName.slice(0, 18)}` : "Upload Menu Photo"}
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={handleMenuPhotoChange}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setBulkRaw(SAMPLE_JSON_MENU);
                                const { items, error } = parseBulkMenuInput(SAMPLE_JSON_MENU);
                                setBulkError(error);
                                setBulkPreview(error ? null : items);
                              }}
                              className="rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-1.5 font-mono text-[11px] font-bold text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-[#B8FF3B]"
                            >
                              Load Sample JSON
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={7}
                          value={bulkRaw}
                          onChange={(e) => {
                            setBulkRaw(e.target.value);
                            setBulkError(null);
                          }}
                          placeholder={`Paste messy menu text for Gemini AI:\nChicken Dum Biryani 240\nGhee Roast 105\nFilter Coffee 40\n\nOR JSON / CSV lines`}
                          className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4 font-mono text-xs text-white placeholder:text-[#A1A1AA]/45 outline-none focus:border-[#B8FF3B]"
                        />

                        {bulkError && (
                          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                            {bulkError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            disabled={aiExtracting}
                            onClick={() => void handleExtractWithGemini()}
                            className="inline-flex items-center gap-1.5 rounded-2xl border border-[#B8FF3B] bg-[#B8FF3B]/15 px-4 py-2.5 text-xs font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/25 disabled:opacity-60"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {aiExtracting
                              ? "Extracting Menu with Gemini…"
                              : "Extract with Gemini AI"}
                          </button>

                          <button
                            type="button"
                            onClick={handleParseBulk}
                            className="inline-flex items-center gap-1.5 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-2.5 text-xs font-bold text-white hover:border-[#B8FF3B]"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            Parse JSON / CSV
                          </button>

                          {bulkPreview && bulkPreview.length > 0 && (
                            <button
                              type="button"
                              onClick={handleConfirmBulkImport}
                              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#B8FF3B] px-5 py-2.5 text-xs font-bold text-[#0D0D0D]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Import {bulkPreview.length}{" "}
                              {bulkPreview.length === 1 ? "Item" : "Items"} into Menu
                            </button>
                          )}
                        </div>

                        {bulkPreview && bulkPreview.length > 0 && (
                          <div className="rounded-2xl border border-[#B8FF3B]/30 bg-[#0D0D0D] p-3">
                            <p className="mb-2 font-mono text-[11px] font-bold uppercase text-[#B8FF3B]">
                              Parsed Preview ({bulkPreview.length}{" "}
                              {bulkPreview.length === 1 ? "dish" : "dishes"})
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {bulkPreview.map((item) => (
                                <div
                                  key={item.localId}
                                  className="flex items-center justify-between rounded-xl border border-[#262626] bg-[#161616] px-3 py-2 text-xs"
                                >
                                  <span className="truncate font-semibold">
                                    {item.name}
                                  </span>
                                  <span className="ml-2 shrink-0 font-mono font-bold text-[#B8FF3B]">
                                    ₹{item.offline_price}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Added Menu Items List */}
                  <div className="rounded-3xl border border-[#262626] bg-[#161616] p-6">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Offline Menu Draft ({menuItems.length}{" "}
                        {menuItems.length === 1 ? "item" : "items"})
                      </h3>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#B8FF3B]">
                        <BadgeCheck className="h-3 w-3" /> ₹0 Markup Policy
                      </span>
                    </div>

                    {menuItems.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-[#262626] bg-[#0D0D0D] p-8 text-center text-xs text-[#A1A1AA]">
                        No items added yet. Use Single Dish Builder or Bulk JSON Importer above.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {menuItems.map((item) => (
                          <div
                            key={item.localId}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-4 py-3"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className={`h-3 w-3 shrink-0 rounded-sm border p-[2px] ${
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
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-white">
                                  {item.name}
                                </p>
                                <p className="font-mono text-[11px] text-[#A1A1AA]">
                                  {item.category} · Counter Rate
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-3">
                              <span className="font-mono text-sm font-bold text-[#B8FF3B]">
                                ₹{item.offline_price}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${item.name}`}
                                onClick={() =>
                                  setMenuItems((prev) =>
                                    prev.filter((x) => x.localId !== item.localId)
                                  )
                                }
                                className="rounded-xl border border-[#262626] p-1.5 text-[#A1A1AA] hover:border-rose-400 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-6 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => goToStep(1)}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-5 py-3 text-xs font-bold text-white hover:border-white/30"
                      >
                        <ArrowLeft className="h-4 w-4" />
                        Back
                      </button>

                      <button
                        type="button"
                        onClick={handleNextFromStep2}
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-6 py-3 text-sm font-bold text-[#0D0D0D] shadow-[0_0_24px_rgba(184,255,59,0.28)] transition hover:brightness-105"
                      >
                        Review &amp; Publish ({menuItems.length})
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* STEP 3: Review & Publish */}
              {step === 3 && (
                <motion.div
                  key="step-3"
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={SPRING_STEP}
                  style={{ willChange: "transform, opacity" }}
                  className="rounded-3xl border border-[#262626] bg-[#161616] p-6 sm:p-8"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#262626] pb-5">
                    <div>
                      <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#B8FF3B]">
                        Final Zero-Commission Verification
                      </span>
                      <h2 className="mt-1 text-2xl font-bold">{name}</h2>
                      <p className="text-xs text-[#A1A1AA]">
                        {area}, Chennai · {cuisine}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B]/15 px-3 py-1 font-mono text-xs font-bold text-[#B8FF3B]">
                      <ShieldCheck className="h-4 w-4" />
                      0% Commission Locked
                    </span>
                  </div>

                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2.5 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4 font-mono text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#A1A1AA]">Direct UPI Payout</span>
                        <span className="font-bold text-[#B8FF3B]">{upiId}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#A1A1AA]">Kitchen Phone</span>
                        <span className="text-white">{phone}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#A1A1AA]">FSSAI Number</span>
                        <span className="text-white">{fssai || "Pending verification"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#A1A1AA]">Customer Fee Structure</span>
                        <span className="text-[#B8FF3B]">Exact Menu + ₹15 (+ courier)</span>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4">
                      <p className="font-mono text-xs uppercase text-[#A1A1AA]">
                        Publishing {menuItems.length} Counter{" "}
                        {menuItems.length === 1 ? "Dish" : "Dishes"}
                      </p>
                      <div className="mt-3 max-h-36 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs">
                        {menuItems.map((m) => (
                          <div key={m.localId} className="flex justify-between">
                            <span className="truncate pr-3 text-white">{m.name}</span>
                            <span className="shrink-0 font-bold text-[#B8FF3B]">
                              ₹{m.offline_price}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {supabaseConfigured && !userEmail && (
                    <div className="mt-6 space-y-4 rounded-2xl border border-[#FF5A1F]/40 bg-[#FF5A1F]/10 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs">
                          <p className="font-bold text-white">
                            Partner sign-in required to publish live
                          </p>
                          <p className="mt-0.5 text-[#A1A1AA]">
                            Your draft menu is saved locally — sign in below via Google, Email, Mobile OTP, or Password to launch.
                          </p>
                        </div>
                        <Link
                          href="/"
                          className="rounded-xl border border-[#262626] bg-[#0D0D0D] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#B8FF3B]"
                        >
                          Open Kitchen Portal
                        </Link>
                      </div>

                      <SupabaseAuthCard
                        redirectPath="/onboarding"
                        emailPlaceholder="owner@gmail.com"
                      />
                    </div>
                  )}

                  <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-[#262626] bg-[#0D0D0D] px-5 py-3 text-xs font-bold text-white hover:border-white/30"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Edit Menu
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handlePublish}
                      className="inline-flex items-center gap-2 rounded-2xl bg-[#B8FF3B] px-7 py-3.5 text-sm font-bold text-[#0D0D0D] shadow-[0_0_32px_rgba(184,255,59,0.3)] transition hover:brightness-105 disabled:opacity-60"
                    >
                      {submitting
                        ? "Publishing Outlet & Menu…"
                        : "Launch Kitchen on NetBite (0% Fee) →"}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </main>
    </div>
  );
}

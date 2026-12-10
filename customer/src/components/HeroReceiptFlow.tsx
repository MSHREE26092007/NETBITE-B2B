"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownRight, ArrowRight, Check, Flame, LocateFixed, MapPin, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import type { LocationFeedback } from "@/lib/use-netbite-location";

interface HeroReceiptFlowProps {
  craving: string;
  onCravingChange: (val: string) => void;
  onExploreClick: () => void;
  onOpenGemini?: () => void;
  zoneLabel: string;
  isDetectedLocation?: boolean;
  detectionMethod?: "gps" | "ip" | "search";
  accuracyMeters?: number;
  detectingLocation?: boolean;
  locationFeedback?: LocationFeedback | null;
  onDetectLocation?: () => void;
}

const SAMPLE_SHOWDOWNS = [
  {
    id: "biryani",
    label: "Chicken Dum Biryani",
    menuPrice: 240,
    otherItem: 310,
    otherPack: 25,
    otherPlat: 10,
    otherSurge: 35,
    otherTip: 20,
    netDelivery: 30,
  },
  {
    id: "shawarma",
    label: "2× Rumali Shawarma",
    menuPrice: 260,
    otherItem: 350,
    otherPack: 30,
    otherPlat: 10,
    otherSurge: 25,
    otherTip: 20,
    netDelivery: 25,
  },
  {
    id: "tiffin",
    label: "Dosa + Idli + Kaapi",
    menuPrice: 180,
    otherItem: 250,
    otherPack: 20,
    otherPlat: 10,
    otherSurge: 30,
    otherTip: 20,
    netDelivery: 25,
  },
];

/** Compositor-friendly spring presets tuned for crisp 60fps settling without overshoot jitter */
const SPRING_RECEIPT = { type: "spring" as const, stiffness: 360, damping: 28, mass: 0.65 };
const SPRING_COLUMN = { type: "spring" as const, stiffness: 280, damping: 28, mass: 0.8 };
const SPRING_PILL = { type: "spring" as const, stiffness: 420, damping: 24, mass: 0.55 };
const SPRING_BADGE_HOVER = { type: "spring" as const, stiffness: 440, damping: 22, mass: 0.5 };

export function HeroReceiptFlow({
  craving,
  onCravingChange,
  onExploreClick,
  onOpenGemini,
  zoneLabel,
  isDetectedLocation,
  detectionMethod,
  accuracyMeters,
  detectingLocation,
  locationFeedback,
  onDetectLocation,
}: HeroReceiptFlowProps) {
  const [activeSample, setActiveSample] = useState(0);
  const s = SAMPLE_SHOWDOWNS[activeSample];
  const otherTotal =
    s.otherItem + s.otherPack + s.otherPlat + s.otherSurge + s.otherTip;
  const netTotal = s.menuPrice + 15 + s.netDelivery;
  const saved = otherTotal - netTotal;
  const hasPinpointGps =
    detectionMethod === "gps" &&
    (!accuracyMeters || accuracyMeters <= 1500);
  const badgePrefix = hasPinpointGps
    ? "GPS LOCKED:"
    : detectionMethod === "ip"
      ? "NEAR"
      : isDetectedLocation
        ? "PINNED:"
        : "LIVE IN";

  return (
    <section
      id="top"
      className="relative overflow-hidden border-b border-[#262626] bg-[#0D0D0D] pb-16 pt-10 sm:pb-24 sm:pt-16"
    >
      {/* Subtle architectural dark grid glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(circle at 18% 20%, rgba(184,255,59,0.12), transparent 42%), radial-gradient(circle at 82% 28%, rgba(255,90,31,0.12), transparent 45%)",
        }}
      />

      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
        {/* Left Column — starts visible for instant First Paint */}
        <motion.div
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING_COLUMN}
          className="space-y-6 lg:col-span-6"
        >
          {/* #B8FF3B Live Zone Badge + Quick Current Location Trigger */}
          <div className="flex flex-wrap items-center gap-2">
            <motion.div
              whileHover={{ scale: 1.03, y: -1 }}
              transition={SPRING_BADGE_HOVER}
              className="inline-flex cursor-default items-center gap-2 rounded-full border border-[#262626] bg-[#161616] px-3.5 py-1.5 text-xs font-semibold text-[#B8FF3B] transition-[border-color,box-shadow] duration-200 hover:border-[#B8FF3B]/50 hover:shadow-[0_0_20px_rgba(184,255,59,0.22)]"
            >
              <Flame className="h-3.5 w-3.5 text-[#FF5A1F]" />
              <span>
                {locationFeedback
                  ? "ZERO COMMISSION · ₹0 MARKUP · ₹0 TIP"
                  : `${badgePrefix} ${zoneLabel.toUpperCase()} · NO MARKUP. NO TIP.`}
              </span>
            </motion.div>

            {onDetectLocation && (
              <>
                <motion.button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent("netbite_open_location_detector"));
                    onDetectLocation();
                  }}
                  disabled={detectingLocation}
                  whileHover={{ scale: 1.04, y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_BADGE_HOVER}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#B8FF3B]/35 bg-[#B8FF3B]/10 px-3 py-1.5 text-xs font-semibold text-[#B8FF3B] transition-shadow duration-200 hover:shadow-[0_0_16px_rgba(184,255,59,0.3)] disabled:opacity-60"
                >
                  <LocateFixed
                    className={`h-3.5 w-3.5 ${detectingLocation ? "animate-spin" : ""}`}
                  />
                  <span>{detectingLocation ? "Locating…" : "Detect my location"}</span>
                </motion.button>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent("netbite_open_location_detector"))
                  }
                  className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#161616] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B]/60 hover:text-white"
                >
                  <MapPin className="h-3 w-3 text-[#FF5A1F]" />
                  <span>
                    {typeof accuracyMeters === "number" && detectionMethod === "gps"
                      ? `Map · ±${accuracyMeters}m`
                      : "Accuracy Map"}
                  </span>
                </button>
              </>
            )}
          </div>

          {locationFeedback && (
            <p
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] ${
                locationFeedback.type === "gps"
                  ? "border-[#B8FF3B]/35 bg-[#B8FF3B]/10 text-[#B8FF3B]"
                  : "border-[#FF5A1F]/40 bg-[#FF5A1F]/10 text-[#FF5A1F]"
              }`}
            >
              {locationFeedback.message}
            </p>
          )}

          <h1 className="text-4xl font-bold leading-[1.03] tracking-tight text-white sm:text-6xl">
            Real Menu Prices.{" "}
            <span className="text-[#B8FF3B]">Flat ₹15 Fee.</span>{" "}
            <span className="text-[#FF5A1F]">No Cap.</span>
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-[#A1A1AA] sm:text-lg">
            Direct from Chennai kitchens to your hostel, PG, or apartment. We
            charge restaurants <span className="font-semibold text-white">0% commission</span>,
            so you pay the exact counter menu price + a flat{" "}
            <span className="font-semibold text-white">₹15 NetBite platform fee</span> +
            at-cost direct bike courier (from ₹25). No surge, no tip, no packaging hike.
          </p>

          {/* Craving search bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onExploreClick();
            }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                type="text"
                value={craving}
                onChange={(e) => onCravingChange(e.target.value)}
                placeholder="Search biryani, shawarma, momos, dosa…"
                className="w-full rounded-2xl border border-[#262626] bg-[#161616] py-3.5 pl-11 pr-4 text-sm text-white placeholder:text-[#A1A1AA]/70 outline-none transition focus:border-[#B8FF3B]"
              />
            </div>
            <motion.button
              type="submit"
              whileHover={{ scale: 1.02, y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={SPRING_BADGE_HOVER}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] px-6 py-3.5 text-sm font-bold text-[#0D0D0D] shadow-[0_0_30px_rgba(184,255,59,0.28)] transition-[filter,box-shadow] duration-200 hover:brightness-105 hover:shadow-[0_0_36px_rgba(184,255,59,0.45)]"
            >
              Explore Menu-Rate Food
              <ArrowRight className="h-4 w-4" />
            </motion.button>
            {onOpenGemini && (
              <motion.button
                type="button"
                onClick={onOpenGemini}
                whileHover={{ scale: 1.02, y: -1 }}
                whileTap={{ scale: 0.98 }}
                transition={SPRING_BADGE_HOVER}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-[#B8FF3B]/45 bg-[#161616] px-4 py-3.5 text-sm font-bold text-[#B8FF3B] transition hover:bg-[#B8FF3B]/15"
              >
                <Sparkles className="h-4 w-4" />
                Ask Gemini
              </motion.button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#A1A1AA]">
            <motion.span
              whileHover={{ scale: 1.03 }}
              transition={SPRING_BADGE_HOVER}
              className="inline-flex cursor-default items-center gap-1.5 rounded-full border border-[#B8FF3B]/25 bg-[#B8FF3B]/10 px-2.5 py-1 font-medium text-[#B8FF3B] transition-shadow duration-200 hover:shadow-[0_0_14px_rgba(184,255,59,0.3)]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#B8FF3B]" />
              100% Menu Price Verified
            </motion.span>
            <span>·</span>
            <span>₹0 Packaging Hype</span>
            <span>·</span>
            <span>Zero Surge Pricing</span>
          </div>
        </motion.div>

        {/* Right Column — 2D Animated Live Bill Comparison Flow */}
        <motion.div
          initial={false}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={SPRING_COLUMN}
          className="lg:col-span-6"
        >
          <div className="rounded-3xl border border-[#262626] bg-[#161616] p-4 shadow-2xl sm:p-6">
            {/* Switcher tabs */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
                2D Receipt Showdown
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_SHOWDOWNS.map((sample, idx) => {
                  const isActive = idx === activeSample;
                  return (
                    <motion.button
                      key={sample.id}
                      type="button"
                      onClick={() => setActiveSample(idx)}
                      whileHover={{ scale: 1.04 }}
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_BADGE_HOVER}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-[color,border-color,box-shadow] duration-200 ${
                        isActive
                          ? "bg-[#B8FF3B] text-[#0D0D0D] hover:shadow-[0_0_16px_rgba(184,255,59,0.45)]"
                          : "border border-[#262626] bg-[#0D0D0D] text-[#A1A1AA] hover:border-[#3f3f46] hover:text-white"
                      }`}
                    >
                      {sample.label}
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Side-by-side animated receipts */}
            <div className="relative grid gap-4 sm:grid-cols-2">
              {/* Animated 2D SVG flow bridge between receipts on desktop */}
              <svg
                className="pointer-events-none absolute left-1/2 top-1/2 z-20 hidden -translate-x-1/2 -translate-y-1/2 sm:block"
                width="48"
                height="48"
                viewBox="0 0 48 48"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="24" cy="24" r="18" fill="#0D0D0D" stroke="#262626" strokeWidth="1.5" />
                <motion.path
                  d="M15 24H32M32 24L27 19M32 24L27 29"
                  stroke="#B8FF3B"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ x: 0 }}
                  animate={{ x: [0, 3, 0] }}
                  transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
                  style={{ willChange: "transform" }}
                />
              </svg>

              {/* Other Apps Receipt — AnimatePresence skips initial mount jump, smoothly swaps on tab click */}
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`other-${s.id}`}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -6, transition: { duration: 0.12 } }}
                  transition={SPRING_RECEIPT}
                  style={{ willChange: "transform, opacity" }}
                  className="rounded-2xl border border-[#262626] bg-[#0D0D0D] p-4"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-rose-400">
                      Other Apps
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
                      <X className="h-3 w-3" /> Inflated
                    </span>
                  </div>

                  <div className="space-y-2 font-mono text-xs text-[#A1A1AA]">
                    <div className="flex justify-between">
                      <span>Menu markup (~30%)</span>
                      <span className="text-white">₹{s.otherItem}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Packaging tax</span>
                      <span className="text-rose-300">+₹{s.otherPack}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Platform fee</span>
                      <span className="text-rose-300">+₹{s.otherPlat}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Rain / Surge fee</span>
                      <span className="text-rose-300">+₹{s.otherSurge}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tip nudge</span>
                      <span className="text-rose-300">+₹{s.otherTip}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-dashed border-[#262626] pt-3">
                    <span className="text-xs text-[#A1A1AA]">Bill Total</span>
                    <span className="font-mono text-lg font-bold text-rose-400 line-through decoration-2">
                      ₹{otherTotal}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* NetBite Glowing Receipt */}
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`netbite-${s.id}`}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 6, transition: { duration: 0.12 } }}
                  transition={SPRING_RECEIPT}
                  style={{ willChange: "transform, opacity" }}
                  className="relative rounded-2xl border-2 border-[#B8FF3B] bg-[#0D0D0D] p-4 shadow-[0_0_32px_rgba(184,255,59,0.16)]"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#B8FF3B]">
                      NetBite
                    </span>
                    {/* #B8FF3B Exact Menu badge with spring hover + GPU glow */}
                    <motion.span
                      className="inline-flex cursor-default items-center gap-1 rounded-full border border-[#B8FF3B]/30 bg-[#B8FF3B]/15 px-2 py-0.5 text-[10px] font-bold text-[#B8FF3B] transition-shadow duration-200 hover:shadow-[0_0_18px_rgba(184,255,59,0.5)]"
                      whileHover={{ scale: 1.07, y: -1 }}
                      transition={SPRING_BADGE_HOVER}
                    >
                      <Check className="h-3 w-3" /> Exact Menu
                    </motion.span>
                  </div>

                  <div className="space-y-2 font-mono text-xs text-[#A1A1AA]">
                    <div className="flex justify-between">
                      <span>Exact offline price</span>
                      <span className="font-semibold text-white">₹{s.menuPrice}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Flat NetBite fee</span>
                      <span className="font-semibold text-[#B8FF3B]">+₹15</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Direct bike courier</span>
                      <span className="text-white">+₹{s.netDelivery}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Hidden packaging</span>
                      <span className="text-[#B8FF3B]">₹0</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Forced tip / Surge</span>
                      <span className="text-[#B8FF3B]">₹0</span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-dashed border-[#262626] pt-3">
                    <span className="text-xs font-semibold text-white">True Total</span>
                    <span className="font-mono text-xl font-bold text-[#B8FF3B]">
                      ₹{netTotal}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Dynamic Saved Pill — spring pop with hover glow */}
            <motion.div
              key={`save-${s.id}`}
              initial={false}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_PILL}
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#B8FF3B]/40 bg-[#B8FF3B]/10 px-4 py-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-white sm:text-sm">
                <ArrowDownRight className="h-4 w-4 text-[#B8FF3B]" />
                <span>
                  Ordering <span className="text-[#B8FF3B]">{s.label}</span> direct saves
                  real cash every time
                </span>
              </div>
              {/* #B8FF3B You Saved badge with spring hover micro-interaction */}
              <motion.span
                className="cursor-default rounded-full bg-[#B8FF3B] px-3 py-1 font-mono text-xs font-bold text-[#0D0D0D] transition-shadow duration-200 hover:shadow-[0_0_20px_rgba(184,255,59,0.6)]"
                whileHover={{ scale: 1.07, y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={SPRING_BADGE_HOVER}
              >
                You Saved ₹{saved}
              </motion.span>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

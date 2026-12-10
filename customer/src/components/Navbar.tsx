"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Flame,
  ReceiptText,
  ShoppingBag,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { LocationDetector } from "@/components/LocationDetector";
import type { LocationProbeSnapshot } from "@/components/LocationAccuracyMap";
import { SupabaseAuthCard } from "@/components/SupabaseAuthCard";
import type { ChennaiZone } from "@/lib/netbite-data";
import {
  useCustomerOrderHistory,
  useGoogleAuth,
} from "@/lib/supabase/netbite-hooks";
import type {
  GeocodeSearchCandidate,
  LocationFeedback,
} from "@/lib/use-netbite-location";

interface NavbarProps {
  selectedZone: ChennaiZone;
  detectingLocation: boolean;
  locationFeedback: LocationFeedback | null;
  lastLocationProbe?: LocationProbeSnapshot | null;
  onDetectCurrentLocation: () => Promise<boolean>;
  onPickMapCoords?: (lat: number, lng: number) => void;
  onSelectPresetZone: (zone: ChennaiZone) => void;
  onSelectSearchedPlace: (place: GeocodeSearchCandidate) => void;
  onSearchLocations: (query: string) => Promise<GeocodeSearchCandidate[]>;
  cartCount: number;
  onOpenCart: () => void;
}

export function Navbar({
  selectedZone,
  detectingLocation,
  locationFeedback,
  lastLocationProbe,
  onDetectCurrentLocation,
  onPickMapCoords,
  onSelectPresetZone,
  onSelectSearchedPlace,
  onSearchLocations,
  cartCount,
  onOpenCart,
}: NavbarProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const { user, isSupabaseConnected, signOut } = useGoogleAuth();
  const { orders: orderHistory } = useCustomerOrderHistory();

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth_error")) {
      queueMicrotask(() => {
        if (!cancelled) setAuthModalOpen(true);
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAccountButton() {
    if (user) {
      await signOut();
      return;
    }
    setAuthModalOpen(true);
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#262626] bg-[#0D0D0D]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-1.5 px-2.5 sm:gap-3 sm:px-6">
          {/* Custom NetBite Wordmark + Node-and-Bite SVG */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-initial sm:gap-4">
            <a href="#top" className="group flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              <svg
                width="30"
                height="30"
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="shrink-0 transition-transform duration-300 group-hover:scale-105 sm:h-[34px] sm:w-[34px]"
              >
                <rect
                  x="1"
                  y="1"
                  width="34"
                  height="34"
                  rx="10"
                  fill="#161616"
                  stroke="#262626"
                  strokeWidth="1.5"
                />
                {/* Bite ring path */}
                <path
                  d="M25.5 14.5A8.5 8.5 0 1 0 23.5 24.8A4.2 4.2 0 0 1 25.5 14.5Z"
                  fill="#B8FF3B"
                />
                {/* Node link */}
                <circle cx="26.5" cy="11.5" r="2.75" fill="#FF5A1F" />
                <circle cx="11" cy="24.5" r="2" fill="#0D0D0D" />
                <line
                  x1="16"
                  y1="18"
                  x2="24.5"
                  y2="13"
                  stroke="#0D0D0D"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              <div className="leading-none">
                <span className="text-base font-bold tracking-tight text-white sm:text-xl">
                  Net<span className="text-[#B8FF3B]">Bite</span>
                </span>
                <span className="mt-0.5 hidden text-[10px] font-medium uppercase tracking-[0.18em] text-[#A1A1AA] sm:block">
                  Chennai · ₹0 Markup
                </span>
              </div>
            </a>

            {/* Live Current Location Detector & Corridor Selector */}
            <LocationDetector
              selectedZone={selectedZone}
              detecting={detectingLocation}
              feedback={locationFeedback}
              lastProbe={lastLocationProbe}
              onDetectCurrent={onDetectCurrentLocation}
              onPickCoords={onPickMapCoords}
              onSelectPreset={onSelectPresetZone}
              onSelectPlace={onSelectSearchedPlace}
              onSearchLocations={onSearchLocations}
            />
          </div>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
            <Link
              href="/build"
              aria-label="Build Your Own Plate"
              title="Build Breakfast, Meals, Lunch, Dinner & Snacks"
              className="inline-flex items-center gap-1 rounded-full border border-[#FF5A1F]/40 bg-[#FF5A1F]/10 px-2 py-2 text-xs font-semibold text-[#FF5A1F] transition hover:bg-[#FF5A1F] hover:text-white sm:gap-1.5 sm:px-3"
            >
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">Build Meal</span>
            </Link>

            {/* Orders — icon-only on mobile to prevent navbar overflow */}
            <Link
              href="/orders"
              aria-label={`Order history and invoices (${orderHistory.length})`}
              title="Order History & Instant Invoices"
              className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#161616] px-2 py-2 text-xs font-semibold text-white transition hover:border-[#B8FF3B]/60 hover:text-[#B8FF3B] sm:gap-1.5 sm:px-3"
            >
              <ReceiptText className="h-3.5 w-3.5 shrink-0 text-[#B8FF3B]" />
              <span className="hidden sm:inline">Orders</span>
              {orderHistory.length > 0 && (
                <span className="hidden sm:inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B8FF3B]/20 px-1 font-mono text-[10px] font-bold text-[#B8FF3B]">
                  {orderHistory.length}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={handleAccountButton}
              title={
                isSupabaseConnected
                  ? "Sign in with Google, Mobile OTP or Email"
                  : "Sign in"
              }
              className="inline-flex items-center gap-1 rounded-full border border-[#262626] bg-[#161616] px-2 py-2 text-xs font-semibold text-[#A1A1AA] transition hover:border-[#B8FF3B]/50 hover:text-white sm:gap-1.5 sm:px-3"
            >
              {user ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 text-[#B8FF3B]" />
                  <span className="max-w-[72px] truncate sm:max-w-[120px]">
                    {user.name ?? user.email?.split("@")[0] ?? user.phone ?? "Signed in"}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[#B8FF3B]" />
                  <span>Sign in</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart (${cartCount} items)`}
              className="relative inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B] px-3 py-2 text-xs font-bold text-[#0D0D0D] shadow-[0_0_24px_rgba(184,255,59,0.28)] transition hover:brightness-105 active:scale-95 sm:gap-2 sm:px-4"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden min-[390px]:inline">Cart</span>
              <AnimatePresence mode="popLayout">
                {cartCount > 0 && (
                  <motion.span
                    key={cartCount}
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.5, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 24 }}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0D0D0D] px-1.5 font-mono text-[11px] font-bold text-[#B8FF3B]"
                  >
                    {cartCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>
        </div>
      </header>

      {/* Supabase Auth Modal (Google OAuth + Email Magic Link) */}
      <AnimatePresence>
        {authModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setAuthModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ type: "spring", stiffness: 340, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="netbite-signin-title"
              className="w-full max-w-md rounded-3xl border border-[#262626] bg-[#161616] p-6 text-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#B8FF3B]">
                    <Sparkles className="h-3 w-3" /> {isSupabaseConnected ? "Live Auth · Supabase" : "Sign in to NetBite"}
                  </span>
                  <h2 id="netbite-signin-title" className="mt-2 text-xl font-bold">
                    Sign in to NetBite
                  </h2>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Track your zero-markup Chennai orders and download instant GST invoices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(false)}
                  aria-label="Close sign in"
                  className="rounded-xl border border-[#262626] bg-[#0D0D0D] p-2 text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5">
                <SupabaseAuthCard
                  redirectPath="/"
                  emailPlaceholder="you@gmail.com"
                  onAuthenticated={() => setAuthModalOpen(false)}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

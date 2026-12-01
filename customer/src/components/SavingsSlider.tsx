"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useSpring } from "framer-motion";
import { Calculator, TrendingUp } from "lucide-react";

/**
 * Animated counter that springs to its target value directly via a DOM ref,
 * avoiding React state re-renders per frame while preserving identical SSR/client markup.
 */
function SpringCounter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Capture initial value once so React never overwrites mid-animation text on parent re-renders
  const [initialValue] = useState(value);
  const spring = useSpring(initialValue, {
    stiffness: 220,
    damping: 26,
    mass: 0.75,
    restDelta: 0.5,
  });

  useEffect(() => {
    spring.set(value);
  }, [value, spring]);

  useEffect(() => {
    return spring.on("change", (latest) => {
      if (ref.current) {
        ref.current.textContent = `₹${Math.round(latest).toLocaleString("en-IN")}`;
      }
    });
  }, [spring]);

  return <span ref={ref}>₹{initialValue.toLocaleString("en-IN")}</span>;
}

/** GPU-composited spring for horizontal bar translation */
const BAR_SPRING = { type: "spring" as const, stiffness: 260, damping: 28, mass: 0.7 };
/** Snappy spring for #B8FF3B badge and highlight card hover micro-interactions */
const BADGE_HOVER_SPRING = { type: "spring" as const, stiffness: 400, damping: 22, mass: 0.55 };

export function SavingsSlider() {
  const [foodBill, setFoodBill] = useState(400);

  // Standard 30%-markup apps add ~30% to menu + ₹45 in packaging/platform/tip
  const otherAppTotal = Math.round(foodBill * 1.3) + 45;
  const netBiteTotal = foodBill + 15;
  const perOrderSavings = Math.max(0, otherAppTotal - netBiteTotal);
  const monthlySavings = perOrderSavings * 12;

  const maxBar = Math.round(1500 * 1.3) + 45;
  const otherBarPct = Math.min(100, (otherAppTotal / maxBar) * 100);
  const netBiteBarPct = Math.min(100, (netBiteTotal / maxBar) * 100);
  const otherBarOffset = `${(otherBarPct - 100).toFixed(2)}%`;
  const netBiteBarOffset = `${(netBiteBarPct - 100).toFixed(2)}%`;

  return (
    <section className="border-b border-[#262626] bg-[#0D0D0D] py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-widest text-[#FF5A1F]">
              <Calculator className="h-3.5 w-3.5" />
              Anti-Markup Calculator
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Drag your food bill. Watch app markups expose themselves.
            </h2>
          </div>
          <p className="max-w-sm text-sm text-[#A1A1AA]">
            Formula: NetBite ={" "}
            <motion.span
              whileHover={{ scale: 1.05, y: -1 }}
              transition={BADGE_HOVER_SPRING}
              className="inline-block cursor-default rounded-md border border-[#B8FF3B]/30 bg-[#B8FF3B]/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-[#B8FF3B] transition-shadow duration-200 hover:shadow-[0_0_14px_rgba(184,255,59,0.35)]"
            >
              Counter Food + ₹15 fee
            </motion.span>{" "}
            vs 30%-markup apps + ₹45 extras (plus direct bike courier at cost).
          </p>
        </div>

        <div className="grid gap-6 rounded-3xl border border-[#262626] bg-[#161616] p-5 sm:p-8 lg:grid-cols-12">
          {/* Left: Tactile Slider & Readouts */}
          <div className="space-y-6 lg:col-span-7">
            <div>
              <div className="mb-3 flex items-baseline justify-between">
                <label
                  htmlFor="food-bill-slider"
                  className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]"
                >
                  Exact Dine-In Food Bill
                </label>
                {/* #B8FF3B live bill readout badge with hover micro-interaction */}
                <motion.span
                  whileHover={{ scale: 1.06, y: -1 }}
                  transition={BADGE_HOVER_SPRING}
                  className="cursor-default rounded-xl border border-[#B8FF3B]/30 bg-[#B8FF3B]/10 px-3 py-1 font-mono text-2xl font-bold text-[#B8FF3B] transition-shadow duration-200 hover:shadow-[0_0_18px_rgba(184,255,59,0.35)] sm:text-3xl"
                >
                  ₹{foodBill.toLocaleString("en-IN")}
                </motion.span>
              </div>

              <input
                id="food-bill-slider"
                type="range"
                min={150}
                max={1500}
                step={10}
                value={foodBill}
                onChange={(e) => setFoodBill(Number(e.target.value))}
                className="netbite-slider w-full"
              />

              <div className="mt-2 flex justify-between font-mono text-[11px] text-[#A1A1AA]">
                <span>₹150</span>
                <span>₹500</span>
                <span>₹1,000</span>
                <span>₹1,500</span>
              </div>
            </div>

            {/* Animated 2D Comparison Bar Charts (GPU translateX — zero layout reflow) */}
            <div className="space-y-4 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-5">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <span className="text-[#A1A1AA]">
                    Other Apps (30% markup + ₹45 extras)
                  </span>
                  <span className="font-mono text-rose-400">
                    <SpringCounter value={otherAppTotal} />
                  </span>
                </div>
                <div className="h-5 w-full rounded-full bg-[#161616] p-0.5 ring-1 ring-[#262626]">
                  <div className="h-full w-full overflow-hidden rounded-full">
                    <motion.div
                      className="h-full w-full rounded-full bg-gradient-to-r from-[#FF5A1F] to-rose-500"
                      initial={{ x: otherBarOffset }}
                      animate={{ x: otherBarOffset }}
                      transition={BAR_SPRING}
                      style={{ willChange: "transform" }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                  <span className="text-white">NetBite (Counter Food + ₹15 platform fee)</span>
                  <span className="font-mono text-[#B8FF3B]">
                    <SpringCounter value={netBiteTotal} />
                  </span>
                </div>
                <div className="h-5 w-full rounded-full bg-[#161616] p-0.5 ring-1 ring-[#262626]">
                  <div className="h-full w-full overflow-hidden rounded-full">
                    <motion.div
                      className="h-full w-full rounded-full bg-[#B8FF3B]"
                      initial={{ x: netBiteBarOffset }}
                      animate={{ x: netBiteBarOffset }}
                      transition={BAR_SPRING}
                      style={{ willChange: "transform" }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Spring Savings Highlights */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            {/* Per-order savings card */}
            <motion.div
              className="cursor-default rounded-2xl border border-[#262626] bg-[#0D0D0D] p-5 transition-[border-color,box-shadow] duration-200 hover:border-[#B8FF3B]/40 hover:shadow-[0_0_24px_rgba(184,255,59,0.12)]"
              whileHover={{ scale: 1.015, y: -2 }}
              transition={BADGE_HOVER_SPRING}
              style={{ willChange: "transform" }}
            >
              <p className="font-mono text-xs uppercase tracking-wider text-[#A1A1AA]">
                Savings on this order
              </p>
              <p className="mt-2 font-mono text-4xl font-bold text-white">
                <SpringCounter value={perOrderSavings} />
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                That&apos;s {Math.round((perOrderSavings / otherAppTotal) * 100)}%
                cash saved directly vs aggregator pricing.
              </p>
            </motion.div>

            {/* Monthly flex card — #B8FF3B bordered card + pill micro-interaction */}
            <motion.div
              className="cursor-default rounded-2xl border-2 border-[#B8FF3B] bg-[#B8FF3B]/10 p-5 shadow-[0_0_28px_rgba(184,255,59,0.12)] transition-shadow duration-200 hover:shadow-[0_0_38px_rgba(184,255,59,0.28)]"
              whileHover={{ scale: 1.015, y: -2 }}
              transition={BADGE_HOVER_SPRING}
              style={{ willChange: "transform" }}
            >
              <div className="flex items-center justify-between gap-2">
                <motion.span
                  whileHover={{ scale: 1.06 }}
                  transition={BADGE_HOVER_SPRING}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FF3B] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#0D0D0D] transition-shadow duration-200 hover:shadow-[0_0_16px_rgba(184,255,59,0.55)]"
                >
                  Monthly Flex (12 orders)
                </motion.span>
                <TrendingUp className="h-4 w-4 text-[#B8FF3B]" />
              </div>
              <p className="mt-3 font-mono text-4xl font-bold text-[#B8FF3B] sm:text-5xl">
                <SpringCounter value={monthlySavings} />
              </p>
              <p className="mt-1.5 text-xs text-white/80">
                Stay at 12 deliveries/month — keep an extra{" "}
                <span className="font-bold text-[#B8FF3B]">
                  ₹{(monthlySavings * 12).toLocaleString("en-IN")}/year
                </span>{" "}
                in your pocket.
              </p>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}

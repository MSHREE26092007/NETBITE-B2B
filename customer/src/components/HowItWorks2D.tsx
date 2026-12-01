"use client";

import { motion } from "framer-motion";
import { Bike, ReceiptText, Utensils } from "lucide-react";

const STEPS = [
  {
    step: "01",
    title: "Pick at Offline Menu Price",
    desc: "Verified local restaurant menus across Chennai with ₹0 item inflation.",
    icon: Utensils,
    accent: "#B8FF3B",
    isLime: true,
  },
  {
    step: "02",
    title: "Flat ₹15 Platform Fee",
    desc: "One flat ₹15 NetBite fee per order—no percentage commission, no rain tax, no hidden packaging, no tip pressure.",
    icon: ReceiptText,
    accent: "#FF5A1F",
    isLime: false,
  },
  {
    step: "03",
    title: "Direct Bike Dispatch (At Cost)",
    desc: "Hyperlocal courier fare (from ₹25 for ≤2 km) passed 100% to your rider straight from kitchen to door.",
    icon: Bike,
    accent: "#B8FF3B",
    isLime: true,
  },
];

/** Dedicated zero-delay spring for card & badge hover micro-interactions */
const HOVER_SPRING = { type: "spring" as const, stiffness: 420, damping: 22, mass: 0.55 };

export function HowItWorks2D() {
  return (
    <section className="border-b border-[#262626] bg-[#0D0D0D] py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-12 max-w-2xl">
          <motion.span
            whileHover={{ scale: 1.05, y: -1 }}
            transition={HOVER_SPRING}
            className="inline-flex cursor-default items-center rounded-full border border-[#B8FF3B]/30 bg-[#B8FF3B]/10 px-3 py-1 font-mono text-xs font-bold uppercase tracking-widest text-[#B8FF3B] transition-shadow duration-200 hover:shadow-[0_0_16px_rgba(184,255,59,0.35)]"
          >
            2D Network Flow
          </motion.span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            How NetBite cuts the middleman in 3 hops.
          </h2>
        </div>

        <div className="relative">
          {/* Horizontal Desktop SVG Animated Dashed Flow */}
          <svg
            className="pointer-events-none absolute left-0 right-0 top-[54px] hidden h-12 w-full md:block"
            viewBox="0 0 1000 48"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            {/* Static track */}
            <line
              x1="150"
              y1="24"
              x2="850"
              y2="24"
              stroke="#262626"
              strokeWidth="2"
            />
            {/* Animated lime dashed flow — strokeDasharray="8 8" (period 16), -32 = exact 2x loop */}
            <motion.line
              x1="150"
              y1="24"
              x2="850"
              y2="24"
              stroke="#B8FF3B"
              strokeWidth="2.5"
              strokeDasharray="8 8"
              initial={{ strokeDashoffset: 0 }}
              animate={{ strokeDashoffset: [0, -32] }}
              transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
            />
            {/* Signal pulse — fades cleanly in & out so loop never snaps abruptly */}
            <motion.circle
              cy="24"
              r="5"
              fill="#FF5A1F"
              initial={{ cx: 150, opacity: 0 }}
              animate={{ cx: [150, 850], opacity: [0, 1, 1, 0] }}
              transition={{
                repeat: Infinity,
                duration: 2.6,
                ease: "easeInOut",
                times: [0, 0.08, 0.92, 1],
              }}
            />
          </svg>

          {/* Vertical Mobile SVG Animated Dashed Flow — sits strictly behind opaque cards */}
          <svg
            className="pointer-events-none absolute bottom-10 left-[32px] top-10 z-0 w-6 md:hidden"
            viewBox="0 0 24 300"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            <line x1="12" y1="0" x2="12" y2="300" stroke="#262626" strokeWidth="2" />
            <motion.line
              x1="12"
              y1="0"
              x2="12"
              y2="300"
              stroke="#B8FF3B"
              strokeWidth="2.5"
              strokeDasharray="8 8"
              initial={{ strokeDashoffset: 0 }}
              animate={{ strokeDashoffset: [0, -32] }}
              transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
            />
          </svg>

          <div className="relative z-10 grid gap-6 md:grid-cols-3 md:gap-8">
            {STEPS.map((s) => {
              const Icon = s.icon;
              return (
                /* Starts at opacity: 1 so mobile/fast scroll never catches blank cards */
                <motion.div
                  key={s.step}
                  initial={false}
                  whileHover={{ y: -4 }}
                  transition={HOVER_SPRING}
                  className={`relative z-10 flex h-full cursor-default gap-4 rounded-2xl border border-[#262626] bg-[#161616] p-5 transition-colors duration-200 md:flex-col ${
                    s.isLime
                      ? "hover:border-[#B8FF3B]/45"
                      : "hover:border-[#FF5A1F]/45"
                  }`}
                >
                    <div className="flex items-center justify-between md:mb-2">
                      {/* Icon node — hover scale + crisp accent glow */}
                      <motion.div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#262626] bg-[#0D0D0D] transition-shadow duration-200 ${
                          s.isLime
                            ? "shadow-[0_0_20px_rgba(184,255,59,0.14)] hover:border-[#B8FF3B]/60 hover:shadow-[0_0_26px_rgba(184,255,59,0.45)]"
                            : "shadow-[0_0_20px_rgba(255,90,31,0.14)] hover:border-[#FF5A1F]/60 hover:shadow-[0_0_26px_rgba(255,90,31,0.45)]"
                        }`}
                        whileHover={{ scale: 1.09 }}
                        transition={HOVER_SPRING}
                      >
                        <Icon className="h-5 w-5" style={{ color: s.accent }} />
                      </motion.div>

                      {/* Desktop step node badge */}
                      <motion.span
                        whileHover={{ scale: 1.06 }}
                        transition={HOVER_SPRING}
                        className={`hidden rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold transition-shadow duration-200 md:inline-block ${
                          s.isLime
                            ? "border-[#B8FF3B]/30 bg-[#B8FF3B]/10 text-[#B8FF3B] hover:shadow-[0_0_14px_rgba(184,255,59,0.35)]"
                            : "border-[#FF5A1F]/30 bg-[#FF5A1F]/10 text-[#FF5A1F] hover:shadow-[0_0_14px_rgba(255,90,31,0.35)]"
                        }`}
                      >
                        NODE // {s.step}
                      </motion.span>
                    </div>

                    <div>
                      <span
                        className={`font-mono text-[11px] font-bold md:hidden ${
                          s.isLime ? "text-[#B8FF3B]" : "text-[#FF5A1F]"
                        }`}
                      >
                        NODE // {s.step}
                      </span>
                      <h3 className="mt-1 text-lg font-bold text-white">
                        {s.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                        {s.desc}
                      </p>
                    </div>
                  </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

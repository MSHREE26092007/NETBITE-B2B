"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SiteHeader } from "@/components/site-header";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <PageFrame>{children}</PageFrame>
    </MotionConfig>
  );
}

function PageFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/orders" || pathname === "/build") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#0D0D0D]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg px-4 pb-24 pt-5 text-slate-900">
        <div className="rounded-3xl bg-[#F7F8F5] p-4 shadow-2xl">{children}</div>
      </main>
    </div>
  );
}

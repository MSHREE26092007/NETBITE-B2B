"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReceiptText, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { useCart } from "@/store/cart";
import { cn } from "@/lib/utils";

const customerLinks = [
  { href: "/", label: "NetBite" },
  { href: "/orders", label: "Orders", icon: ReceiptText },
];

export function SiteHeader() {
  const pathname = usePathname();
  const count = useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));

  // Root renders its own dedicated header
  if (pathname === "/") return null;

  return (
    <header className="sticky top-0 z-40 border-b border-[#262626] bg-[#0D0D0D]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#B8FF3B] text-[#0D0D0D]">
            <UtensilsCrossed className="h-4 w-4" />
          </span>
          <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-white">
            NetBite
          </span>
        </Link>

        <nav className="flex items-center gap-1.5">
          {customerLinks.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
                pathname === l.href ||
                  (l.href !== "/" && pathname.startsWith(l.href))
                  ? "bg-[#B8FF3B] text-[#0D0D0D]"
                  : "text-[#A1A1AA] hover:bg-[#161616] hover:text-white"
              )}
            >
              {l.label}
            </Link>
          ))}
          <Link
            href="/cart"
            className="relative ml-1 flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF5A1F] text-white"
            aria-label="Cart"
          >
            <ShoppingBag className="h-4 w-4" />
            {count > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B8FF3B] px-1 text-[10px] font-bold text-[#0D0D0D]">
                {count}
              </span>
            )}
          </Link>
        </nav>
      </div>
    </header>
  );
}

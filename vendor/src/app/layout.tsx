import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "NetBite Kitchen Portal — 0% Commission Partner Dashboard",
  description:
    "Partner onboarding, Gemini menu card digitizer, and live kitchen order management for NetBite Chennai.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0D0D0D",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className="h-full antialiased dark"
    >
      <body className="min-h-full bg-[#0D0D0D] text-white selection:bg-[#B8FF3B] selection:text-[#0D0D0D]">
        {children}
      </body>
    </html>
  );
}

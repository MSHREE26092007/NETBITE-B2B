import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { VoiceAgentProvider } from "@/components/VoiceAgentProvider";
import { VoiceCallWidget } from "@/components/VoiceCallWidget";
import "./globals.css";

export const metadata: Metadata = {
  title: "NetBite — Real Menu Prices. Flat ₹15 Fee. No Cap.",
  description:
    "Chennai's zero-commission, zero-markup food delivery platform. Pay exact offline restaurant menu prices + flat ₹15 platform fee. No markup. No tip.",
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
        <VoiceAgentProvider>
          <AppShell>{children}</AppShell>
          <VoiceCallWidget />
        </VoiceAgentProvider>
      </body>
    </html>
  );
}

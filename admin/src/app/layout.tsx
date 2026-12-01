import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "NetBite Owner Console — Private Operations",
  description: "Private operations and verification console for NetBite Chennai.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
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

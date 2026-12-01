import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NetBite — Real Menu Prices + Live BondaBites Kitchen",
    short_name: "NetBite",
    description:
      "Chennai's zero-markup food delivery app with live build-your-own BondaBites kitchen.",
    start_url: "/",
    display: "standalone",
    background_color: "#0D0D0D",
    theme_color: "#FF5A1F",
    icons: [
      {
        src: "/bondabites/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/bondabites/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}

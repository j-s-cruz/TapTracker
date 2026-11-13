import type { MetadataRoute } from "next";

// Web app manifest (ADR 0004): "Add to Home Screen" opens TapTracker full-screen with its own icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TapTracker",
    short_name: "TapTracker",
    description:
      "Your grocery list: tap a sticker or type to add, check off in the store.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#1d9e75",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

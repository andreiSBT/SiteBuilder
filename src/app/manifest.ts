import type { MetadataRoute } from "next";

/** What a phone or computer needs to know to keep this as an app of its own. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Sitebuilder",
    short_name: "Sitebuilder",
    description: "Build a website out of blocks, then put it online.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#6366f1",
    categories: ["productivity", "design"],
    icons: [
      { src: "/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one to whatever shape its icons are, so it's colour to the edges.
      { src: "/app-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

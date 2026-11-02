import type { MetadataRoute } from "next";

// Icons are static PNGs in public/ (white check on the original purple #5b4cf0; not per-user, left as is). Maskable keeps the mark inside the 80% safe zone.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Family To-Do", short_name: "Family To-Do", start_url: "/", display: "standalone",
    background_color: "#f7f7fb", theme_color: "#3b7bf6",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

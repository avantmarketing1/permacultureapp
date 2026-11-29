import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Canopy — Permaculture Farm Planner",
    short_name: "Canopy",
    description: "Plan and manage your regenerative farm.",
    start_url: "/permaculture/app",
    scope: "/permaculture/app/",
    display: "standalone",
    background_color: "#0d130f",
    theme_color: "#24503a",
    icons: [{ src: "/permaculture/app/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}

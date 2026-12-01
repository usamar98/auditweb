import type { MetadataRoute } from "next";
import { publicPages } from "@/lib/pages";
import { cases, toolsList } from "@/lib/marketing";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return [
    "/",
    "/design",
    ...Object.keys(publicPages).map((x) => "/" + x),
    ...toolsList.map((x) => "/tools/" + x.slug),
    ...cases.map((x) => "/use-cases/" + x.slug),
  ].map((path) => ({ url: new URL(path, base).href }));
}

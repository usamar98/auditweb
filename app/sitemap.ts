import type { MetadataRoute } from "next";
import { publicPages } from "@/lib/pages";
import { cases, toolsList } from "@/lib/marketing";
import { siteUrl } from "@/lib/site";
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "/",
    "/design",
    ...Object.keys(publicPages).map((x) => "/" + x),
    ...toolsList.map((x) => "/tools/" + x.slug),
    ...cases.map((x) => "/use-cases/" + x.slug),
  ].map((path) => ({ url: siteUrl(path) }));
}

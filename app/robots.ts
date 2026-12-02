import type { MetadataRoute } from "next";
import { isSearchableDeployment, siteUrl } from "@/lib/site";
export default function robots(): MetadataRoute.Robots {
  if (!isSearchableDeployment()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/dashboard",
        "/admin",
        "/p/",
        "/api/",
        "/auth/",
        "/maps/google",
        "/reset-password",
        "/onboarding",
      ],
    },
    sitemap: siteUrl("/sitemap.xml"),
  };
}

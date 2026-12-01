import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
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
        "/reset-password",
        "/onboarding",
      ],
    },
    sitemap: new URL(
      "/sitemap.xml",
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    ).href,
  };
}

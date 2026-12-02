import type { NextConfig } from "next";
import { SITE_ORIGIN } from "./lib/site";
const config: NextConfig = {
  serverExternalPackages: ["all-the-cities"],
  experimental: { cpus: 2 },
  poweredByHeader: false,
  devIndicators: false,
  async redirects() {
    // Move public entry points while in-flight OAuth callbacks, workspace sessions
    // and Stripe webhooks can still finish on the host that issued them.
    const routes = [
      ["/", "/"],
      [
        "/:page(design|features|pricing|how-it-works|examples|tools|contact|privacy|terms|refund-policy)",
        "/:page",
      ],
      ["/tools/:slug", "/tools/:slug"],
      ["/use-cases/:slug", "/use-cases/:slug"],
      [
        "/:file(robots\\.txt|llms\\.txt|sitemap\\.xml|opengraph-image|twitter-image)",
        "/:file",
      ],
    ];
    return routes.map(([source, path]) => ({
      source,
      has: [
        {
          type: "host" as const,
          value: "(?:www\\.sitetopitch\\.com|auditweb-snowy\\.vercel\\.app)",
        },
      ],
      destination: SITE_ORIGIN + path,
      permanent: true,
    }));
  },
  async headers() {
    const appUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabase = appUrl ? new URL(appUrl).origin : "";
    const tracker = process.env.SHIP_OR_DIE_SCRIPT_SRC;
    const origin = tracker ? new URL(tracker).origin : "";
    const dev = process.env.NODE_ENV === "development";
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // The same-origin map document supplies its own per-request nonce and frame policy.
        source: "/((?!maps/google/?$).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${dev ? "'unsafe-eval'" : ""} ${origin}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: ${supabase}; media-src 'self' blob: ${supabase}; font-src 'self'; connect-src 'self' ${supabase} ${origin} ${dev ? "ws:" : ""}; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`,
          },
        ],
      },
    ];
  },
};
export default config;

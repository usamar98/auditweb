import type { AdLandingCheck } from "./ad-landing";
export const adPlatformLabels = {
  google: "Google Search",
  bing: "Bing",
  yahoo: "Yahoo",
  transparency: "Google Ads Transparency Center",
} as const;

export type AdPlatform = keyof typeof adPlatformLabels;
export type SearchAdPlatform = Exclude<AdPlatform, "transparency">;
export type AdPlacement = {
  platform: AdPlatform;
  headline: string;
  copy: string;
  adUrl: string | null;
  adUrlKind: "creative" | "sponsored" | "destination" | null;
  landingUrl: string | null;
  sourceUrl: string;
  observedAt: string;
  lastShown?: string;
};

export type SponsoredAd = AdPlacement & {
  id: string;
  business: string;
  domain: string;
};

export type AdBusiness = SponsoredAd & { placements: AdPlacement[] };
export type AdSourceStatus = {
  platform: AdPlatform;
  status: "ok" | "partial" | "unavailable" | "skipped";
};

export type AdSearchCard = AdBusiness & {
  landing: AdLandingCheck | null;
  saveToken: string | null;
};

export type AdSearchResponse = {
  location: string;
  locationKind: "city" | "state";
  searchedAt: string;
  sources: AdSourceStatus[];
  results: AdSearchCard[];
};

import type { AdLandingCheck } from "./ad-landing";
import type { SponsoredAd } from "./ad-source";

export type AdSearchCard = SponsoredAd & {
  landing: AdLandingCheck | null;
  saveToken: string | null;
};

export type AdSearchResponse = {
  location: string;
  searchedAt: string;
  results: AdSearchCard[];
};

import type { DiscoveryQuery, Opportunity } from "./types";

export interface DiscoveryMarket {
  id: string;
  industry: string;
  city: string;
  country: string;
  radiusKm: NonNullable<DiscoveryQuery["radiusKm"]>;
  lastCheckedAt: string | null;
  nextCheckAt: string;
  lastError: string | null;
  newCount: number;
}

export interface DiscoveryWin {
  id: string;
  name: string;
  url: string;
  industry: string | null;
  location: string | null;
  city: string | null;
  country: string | null;
  radiusKm?: DiscoveryQuery["radiusKm"];
}

export interface DiscoveryHub {
  storageReady: boolean;
  markets: DiscoveryMarket[];
  saved: (Opportunity & { prospectId: string | null })[];
  savedPage: number;
  savedTotal: number;
  membership: Record<
    string,
    { prospectId: string | null; url?: string | null }
  >;
  matches: {
    marketId: string;
    opportunity: Opportunity;
    firstSeenAt: string;
  }[];
  wins: DiscoveryWin[];
}

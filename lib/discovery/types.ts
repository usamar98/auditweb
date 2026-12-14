import { z } from "zod";
import { languageCodes } from "./language";
import { DEFAULT_DISCOVERY_RADIUS_KM, DISCOVERY_RADII_KM } from "./limits";

// Explicit null searches the selected city. Older clients omit the radius.
const radius = z.literal(DISCOVERY_RADII_KM).nullable();

export const discoveryQuerySchema = z.object({
  industry: z.string().trim().min(1, "Choose a niche.").max(80),
  city: z.string().trim().min(1, "Enter a city.").max(120),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Enter a two-letter country code.")
    .default("US"),
  minRating: z.number().min(0).max(5).optional(),
  language: z.enum(languageCodes).optional(),
  radiusKm: radius.default(DEFAULT_DISCOVERY_RADIUS_KM),
});
export type DiscoveryQuery = z.infer<typeof discoveryQuerySchema>;

const webLink = z
  .string()
  .max(2048)
  .url()
  .regex(/^https?:\/\//i);
const checkedAt = z.iso.datetime();
export const opportunitySchema = z.object({
  id: z.string().min(1).max(260),
  name: z.string().min(1).max(300),
  url: webLink.nullable(),
  socialUrl: webLink.nullable(),
  industry: z.string().min(1).max(300),
  location: z.string().min(1).max(600),
  source: z.enum(["openstreetmap", "dataforseo", "overture", "denue", "cnpj", "sirene"]),
  market: discoveryQuerySchema
    .pick({ industry: true, city: true, country: true })
    .extend({ radiusKm: radius.optional() })
    .optional(),
  distanceKm: z.number().nonnegative().optional(),
  sourceUrl: webLink,
  googleMaps: z
    .object({
      sourceUrl: webLink.regex(
        /^https:\/\/(?:www\.google\.com\/maps\/search\/\?|maps\.google\.com\/\?cid=)/,
      ),
      checkedAt,
      addedWebsite: z.boolean(),
    })
    .optional(),
  coordinates: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
  contacts: z
    .array(
      z.object({
        kind: z.enum(["email", "phone", "social", "contact_page"]),
        value: z.string().min(1).max(500),
        source_url: webLink,
        observed_at: checkedAt,
        verification: z.string().min(1).max(120),
      }),
    )
    .max(10)
    .optional(),
  checkedAt,
  websiteStatus: z.enum(["website", "social_only", "not_listed"]),
  priority: z.enum(["high", "medium", "review"]),
  pitchAngle: z.string().min(1).max(600),
  evidence: z
    .array(
      z.object({
        label: z.string().min(1).max(160),
        detail: z.string().min(1).max(800),
        url: webLink,
        checkedAt,
      }),
    )
    .min(1)
    .max(10),
  rating: z.number().min(0).max(5).nullable(),
  reviewCount: z.number().int().nonnegative().nullable(),
  pageSignals: z
    .object({
      technologies: z.array(z.string().max(120)).max(20),
      contact: z.boolean(),
      booking: z.boolean(),
      viewport: z.boolean(),
      mobileScore: z.number().min(0).max(100).nullable(),
      inspectedUrl: webLink,
      checkedAt,
    })
    .optional(),
});

export type Opportunity = z.infer<typeof opportunitySchema> & {
  saveToken?: string;
};
export type LeadContact = NonNullable<Opportunity["contacts"]>[number];
export type WebsiteSuggestion = {
  website: string;
  name: string;
  location: string;
  sourceUrl: string;
  phoneConflict: boolean;
};
export interface DiscoverySearchResult {
  results: Opportunity[];
  maps?: { attempted: number; matched: number; failed: number };
  websiteSuggestions?: Record<string, WebsiteSuggestion>;
  provider: Opportunity["source"];
  checkedAt: string;
  marketLabel?: string;
  coverage?: string;
}

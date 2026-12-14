import { z } from "zod";

export const categories = [
  "Website design",
  "Website redesign",
  "WordPress development",
  "Shopify development",
  "Ecommerce development",
  "Landing page development",
  "Local SEO",
  "Technical SEO",
  "Website maintenance",
  "Conversion optimization",
  "Digital marketing",
  "PPC management",
  "CRM implementation",
  "Business automation",
  "Booking systems",
  "Accessibility improvements",
] as const;
const patterns: RegExp[] = [
  /\b(?:web(?:site)?\s+(?:design|development|build)|design (?:and build )?(?:of )?(?:a |the )?(?:new )?website)\b/i,
  /\b(?:web(?:site)?\s+(?:redevelopment|redesign|refresh|replacement)|redesign\w* (?:of )?(?:(?:the|our|a|existing) ){0,3}website)\b/i,
  /\bwordpress\b/i,
  /\bshopify\b/i,
  /\be[- ]?commerce\s+(?:development|platform|website|site|build)\b/i,
  /\blanding[ -]pages?\b/i,
  /\blocal (?:seo|search engine optimi[sz]ation)\b/i,
  /\b(?:technical seo|search engine optimi[sz]ation|SEO services)\b/i,
  /\bwebsite (?:maintenance|support|hosting and maintenance)\b/i,
  /\bconversion (?:rate )?optimi[sz]ation\b/i,
  /\bdigital marketing\b/i,
  /\b(?:pay[ -]per[ -]click|paid (?:search|media)|PPC management)\b/i,
  /\b(?:CRM (?:implementation|system|platform)|customer relationship management)\b/i,
  /\b(?:business (?:process )?automation|workflow automation)\b/i,
  /\b(?:online booking|booking (?:system|platform))\b/i,
  /\b(?:web(?:site)? accessibility|accessibility (?:audit|remediation)|WCAG)\b/i,
];
export const types = [
  "Explicit buying request",
  "Public RFP or tender",
  "Commercial activity signal",
  "Website improvement opportunity",
  "Insufficient evidence",
] as const;
export type Classification = (typeof types)[number];
export const sources = ["uk-ft", "ted", "pncp", "manual"] as const;
export const radarSourceLabels: Record<(typeof sources)[number], string> = {
  "uk-ft": "UK Find a Tender",
  ted: "EU Tenders Electronic Daily",
  pncp: "Brazil PNCP",
  manual: "Workspace import",
};
export interface Opportunity {
  id: string;
  workspace_id: string | null;
  source: (typeof sources)[number];
  external_id: string;
  source_url: string;
  title: string;
  summary: string;
  buyer: string | null;
  website: string | null;
  service: string | null;
  industry: string | null;
  location: string | null;
  country: string | null;
  published_at: string | null;
  verified_at: string | null;
  deadline: string | null;
  budget_min: number | null;
  budget_max: number | null;
  budget_estimate: number | null;
  currency: string | null;
  budget_status: "unknown" | "source estimate" | "source range";
  classification: Classification;
  status: "open" | "closed" | "unknown";
  source_status: "available" | "unverified" | "unavailable";
  evidence: string;
  business_contact: string | null;
  created_at: string;
  updated_source_at: string | null;
}
export function detectService(text: string) {
  const i = patterns.findIndex((p) => p.test(text));
  return i < 0 ? null : categories[i];
}
export function manualClassification(evidence: string): Classification {
  if (!detectService(evidence)) {
    if (
      /\b(?:opening a new (?:branch|location)|launching a new service|announced an expansion)\b/i.test(
        evidence,
      )
    )
      return types[2];
    if (
      /\b(?:broken (?:contact|booking) form|missing (?:contact|booking) (?:form|link)|slow mobile (?:site|page))\b/i.test(
        evidence,
      )
    )
      return types[3];
    return types[4];
  }
  if (
    /\b(?:request for proposals|invitation to tender|invites tenders)\b/i.test(
      evidence,
    )
  )
    return types[1];
  if (
    /\b(?:looking for|seeking|need(?:s)? (?:an? |our )?|hiring|inviting proposals)\b/i.test(
      evidence,
    )
  )
    return types[0];
  return types[4];
}
export const day = 86_400_000;
export function activeRequest(o: Opportunity, now = Date.now()) {
  return (
    (o.classification === types[0] || o.classification === types[1]) &&
    o.status === "open" &&
    o.source_status === "available" &&
    !!o.verified_at &&
    now >= Date.parse(o.verified_at) &&
    now - Date.parse(o.verified_at) < 3 * day &&
    (!o.deadline || Date.parse(o.deadline) > now)
  );
}
export function radarScores(
  o: Opportunity,
  services: readonly string[],
  now = Date.now(),
) {
  const active = activeRequest(o, now);
  const age = o.published_at ? now - Date.parse(o.published_at) : NaN;
  const service = (o.service || "").toLowerCase();
  const match =
    !!service &&
    services.some((s) => {
      const term = s.trim().toLowerCase();
      return (
        term.length > 2 &&
        (service.includes(term) ||
          term.includes(service) ||
          detectService(term)?.toLowerCase() === service)
      );
    });
  const factors = [
    { label: "Verified service request", points: active && o.service ? 35 : 0 },
    {
      label: "Publication recency",
      points: age >= 0 && age <= 30 * day ? (age <= 7 * day ? 20 : 10) : 0,
    },
    { label: "Matches your agency services", points: match ? 20 : 0 },
    { label: "Verified open request", points: active ? 15 : 0 },
    {
      label: "Source publishes a budget",
      points: o.budget_status !== "unknown" ? 5 : 0,
    },
    { label: "Named buyer", points: o.buyer ? 5 : 0 },
  ];
  return {
    intent: factors.reduce((sum, f) => sum + f.points, 0),
    relevance: match ? 100 : 0,
    confidence: (o.source_status === "available" && active
      ? "High"
      : o.source_status === "available"
        ? "Medium"
        : "Low") as "High" | "Medium" | "Low",
    factors,
  };
}
const short = z.string().trim().max(160);
export const filtersSchema = z
  .object({
    country: short.optional(),
    location: short.optional(),
    industry: short.optional(),
    service: z.enum(categories).optional(),
    source: z.enum(sources).optional(),
    classification: z.enum(types).optional(),
    since: z.iso.date().optional(),
    due: z.iso.date().optional(),
    budgetMin: z.number().nonnegative().optional(),
    budgetMax: z.number().nonnegative().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    minScore: z.number().int().min(0).max(100).optional(),
    website: z.enum(["yes", "no"]).optional(),
    only: z
      .enum(["active", "saved", "relevant", "today", "budget", "all"])
      .default("active"),
  })
  .strict()
  .refine(
    (f) =>
      f.budgetMin === undefined ||
      f.budgetMax === undefined ||
      f.budgetMin <= f.budgetMax,
    "Minimum budget exceeds maximum.",
  )
  .refine(
    (f) =>
      (f.budgetMin === undefined && f.budgetMax === undefined) || !!f.currency,
    "Choose a currency for budget filters.",
  );
export type Filters = z.infer<typeof filtersSchema>;
export function matches(
  o: Opportunity,
  filter: Filters,
  services: string[],
  saved: boolean,
  now = Date.now(),
) {
  const score = radarScores(o, services, now);
  if (
    (filter.only === "active" && !activeRequest(o, now)) ||
    (filter.only === "saved" && !saved) ||
    (filter.only === "today" &&
      o.created_at.slice(0, 10) !== new Date(now).toISOString().slice(0, 10)) ||
    (filter.only === "budget" && o.budget_status === "unknown") ||
    (filter.only === "relevant" && !score.relevance)
  )
    return false;
  if (
    filter.only !== "all" &&
    filter.only !== "saved" &&
    (o.status === "closed" || (o.deadline && Date.parse(o.deadline) <= now))
  )
    return false;
  return (
    (!filter.country ||
      o.country?.toLowerCase() === filter.country.toLowerCase()) &&
    (!filter.location ||
      o.location?.toLowerCase().includes(filter.location.toLowerCase())) &&
    (!filter.industry ||
      o.industry?.toLowerCase().includes(filter.industry.toLowerCase())) &&
    (!filter.service || o.service === filter.service) &&
    (!filter.source || filter.source === o.source) &&
    (!filter.classification || filter.classification === o.classification) &&
    (!filter.since ||
      (!!o.published_at && o.published_at.slice(0, 10) >= filter.since)) &&
    (!filter.due || (!!o.deadline && o.deadline.slice(0, 10) <= filter.due)) &&
    (!filter.currency || o.currency === filter.currency) &&
    (filter.budgetMin === undefined ||
      (o.budget_max ?? o.budget_estimate ?? o.budget_min ?? -1) >=
        filter.budgetMin) &&
    (filter.budgetMax === undefined ||
      (o.budget_min ?? o.budget_estimate ?? o.budget_max ?? Infinity) <=
        filter.budgetMax) &&
    (!filter.website || (filter.website === "yes") === !!o.website) &&
    score.intent >= (filter.minScore || 0)
  );
}

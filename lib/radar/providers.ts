import { z } from "zod";
import { safeFetch, validatePublicUrl } from "../intelligence/network";
import { detectService, type Opportunity } from "./model";

const endpoint =
  "https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages";
const publicDate = (v?: string) =>
  v && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
const str = z.string().optional();
const money = z
  .object({
    amount: z.number().nonnegative().max(1e16).optional(),
    currency: str,
  })
  .optional();
const release = z.object({
  ocid: z.string().regex(/^ocds-[a-zA-Z0-9-]{3,100}$/),
  id: z.string().regex(/^\d{6}-\d{4}$/),
  date: z.string(),
  tag: z.array(z.string()),
  buyer: z.object({ id: str, name: str }).optional(),
  parties: z
    .array(
      z.object({
        id: str,
        name: str,
        address: z
          .object({ locality: str, region: str, countryName: str })
          .optional(),
        details: z.object({ url: str }).optional(),
        contactPoint: z.object({ url: str, email: str }).optional(),
      }),
    )
    .optional(),
  tender: z
    .object({
      title: str,
      description: str,
      status: str,
      tenderPeriod: z.object({ endDate: str }).optional(),
      minValue: money,
      maxValue: money,
      value: money,
      mainProcurementCategory: str,
    })
    .optional(),
});
type Release = z.infer<typeof release>;
export type Normalized = Omit<Opportunity, "id" | "created_at">;
export type Page = { releases: unknown[]; next: string | null };
export interface RadarProvider {
  key: string;
  healthCheck(): string;
  search(from: string, to: string, cursor: string | null): Promise<Page>;
  fetch(externalId: string): Promise<Page>;
  normalize(entry: unknown, observed: string): Normalized | null;
  validate(entry: unknown): boolean;
  deduplicate(rows: Normalized[]): Normalized[];
  rateLimitHandling(error: unknown): number;
}
export class ProviderFailure extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter?: string,
  ) {
    super("Find a Tender request failed (" + status + ").");
  }
}
const listingPage = z.object({
  releases: z.array(z.unknown()).max(100),
  links: z.object({ next: z.string().optional() }).optional(),
});
async function readPage(url: URL): Promise<Page> {
  if (
    url.origin !== new URL(endpoint).origin ||
    url.pathname !== new URL(endpoint).pathname ||
    url.username ||
    url.password
  )
    throw new Error("Unexpected procurement endpoint.");
  const result = await safeFetch(url.href, {
    timeout: 15000,
    bytes: 6_000_000,
    redirects: 0,
  });
  if (result.status !== 200)
    throw new ProviderFailure(result.status, result.retryAfter);
  const p = listingPage.parse(JSON.parse(result.bytes.toString("utf8")));
  let next: string | null = null;
  if (p.links?.next) {
    const link = new URL(p.links.next, endpoint);
    if (link.origin !== url.origin || link.pathname !== url.pathname)
      throw new Error("Unexpected procurement cursor origin.");
    next = link.searchParams.get("cursor");
    if (!next || next.length > 600)
      throw new Error("Invalid procurement cursor.");
  }
  return { releases: p.releases, next };
}
function sourceText(s: string | undefined, max: number) {
  return (s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
function website(s: string | undefined) {
  try {
    return s ? validatePublicUrl(s).href : null;
  } catch {
    return null;
  }
}
function normalizeUK(raw: unknown, observed: string): Normalized | null {
  const p = release.safeParse(raw);
  if (!p.success) return null;
  const r: Release = p.data,
    t = r.tender;
  if (!publicDate(r.date)) return null;
  const title = sourceText(t?.title, 400),
    description = sourceText(t?.description, 16000);
  const scopeSentence = description
    .split(/(?<=[.!?])\s+/)
    .find(
      (s) =>
        detectService(s) &&
        /\b(?:procure|commission|seeks?|seeking|provide|provision|supply|design|develop|requirement|services|contract for|looking for)\b/i.test(
          s,
        ) &&
        !/\b(?:submit your tender|submission instructions|use the portal)\b/i.test(
          s,
        ),
    );
  const service = detectService(title) || detectService(scopeSentence || "");
  const party = r.buyer?.id
    ? r.parties?.find((b) => b.id === r.buyer?.id)
    : undefined;
  const isTender = r.tag.some((x) =>
    ["tender", "tenderAmendment", "tenderUpdate"].includes(x),
  );
  const closes =
    r.tag.some((x) =>
      [
        "tenderCancellation",
        "award",
        "awardUpdate",
        "awardCancellation",
        "contract",
        "contractTermination",
      ].includes(x),
    ) ||
    ["cancelled", "unsuccessful", "complete", "withdrawn"].includes(
      t?.status || "",
    );
  const date = publicDate(t?.tenderPeriod?.endDate),
    isOpen =
      isTender &&
      t?.status === "active" &&
      !closes &&
      (!t.tenderPeriod?.endDate ||
        (!!date && Date.parse(date) > Date.parse(observed)));
  const scope = title && detectService(title) ? title : scopeSentence;
  const currency =
    t?.value?.currency || t?.maxValue?.currency || t?.minValue?.currency;
  const amount = (m: NonNullable<typeof t>["value"]) =>
    currency && m?.currency === currency && typeof m.amount === "number"
      ? m.amount
      : null;
  const minimum = amount(t?.minValue),
    maximum = amount(t?.maxValue),
    estimate = amount(t?.value);
  return {
    workspace_id: null,
    source: "uk-ft",
    external_id: r.ocid,
    source_url: "https://www.find-tender.service.gov.uk/Notice/" + r.id,
    title: title || "Procurement notice " + r.id,
    summary: description.slice(0, 1600),
    buyer: sourceText(r.buyer?.name || party?.name, 300) || null,
    website: website(party?.details?.url || party?.contactPoint?.url),
    service,
    industry: null,
    location:
      sourceText(party?.address?.locality || party?.address?.region, 200) ||
      null,
    country: /^(UK|GB|United Kingdom)$/i.test(party?.address?.countryName || "")
      ? "GB"
      : sourceText(party?.address?.countryName, 80) || null,
    published_at: publicDate(r.date),
    updated_source_at: publicDate(r.date),
    verified_at: observed,
    deadline: date,
    budget_min: minimum,
    budget_max: maximum,
    budget_estimate: estimate,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    budget_status:
      minimum !== null || maximum !== null
        ? "source range"
        : estimate !== null
          ? "source estimate"
          : "unknown",
    classification:
      isTender && service ? "Public RFP or tender" : "Insufficient evidence",
    status: isOpen
      ? "open"
      : closes || (date && Date.parse(date) <= Date.parse(observed))
        ? "closed"
        : "unknown",
    source_status: "available",
    evidence:
      sourceText(scope, 650) || "Published notice stage: " + r.tag.join(", "),
    business_contact:
      /^(procurement|tenders?|contracts?|enquiries|info|purchasing|commercial)@[a-z\d.-]+\.[a-z]{2,}$/i.test(
        party?.contactPoint?.email || "",
      )
        ? party!.contactPoint!.email!
        : null,
  };
}
export const ukProcurement: RadarProvider = {
  key: "uk-ft",
  healthCheck: () =>
    process.env.RADAR_UK_ENABLED === "false" ? "disabled" : "enabled",
  search(from, to, cursor) {
    const url = new URL(endpoint);
    url.searchParams.set("updatedFrom", from.slice(0, 19));
    url.searchParams.set("updatedTo", to.slice(0, 19));
    url.searchParams.set("limit", "25");
    url.searchParams.set("stages", "tender");
    if (cursor) url.searchParams.set("cursor", cursor);
    return readPage(url);
  },
  async fetch(externalId) {
    if (!/^ocds-h6vhtk-[a-z\d]{6,15}$/.test(externalId))
      throw new Error("Invalid procurement identifier.");
    const res = await safeFetch(
      "https://www.find-tender.service.gov.uk/api/1.0/ocdsRecordPackages/" +
        externalId,
      { timeout: 10000, bytes: 6_000_000, redirects: 0 },
    );
    if (res.status !== 200)
      throw new ProviderFailure(res.status, res.retryAfter);
    const data = z
      .object({
        records: z
          .array(z.object({ releases: z.array(z.unknown()).max(1000) }))
          .length(1),
      })
      .parse(JSON.parse(res.bytes.toString("utf8")));
    return { releases: data.records[0].releases, next: null };
  },
  validate: (entry) => release.safeParse(entry).success,
  normalize: normalizeUK,
  deduplicate(rows) {
    const byId = new Map<string, Normalized>();
    for (const row of rows) {
      const prev = byId.get(row.external_id);
      if (
        !prev ||
        String(prev.updated_source_at) < String(row.updated_source_at) ||
        (prev.updated_source_at === row.updated_source_at &&
          row.status === "closed")
      )
        byId.set(row.external_id, row);
    }
    return [...byId.values()];
  },
  rateLimitHandling(e) {
    if (!(e instanceof ProviderFailure)) return 15 * 60_000;
    const minimum = (e.status === 429 ? 60 : 15) * 60_000;
    const header = e.retryAfter?.trim();
    if (!header) return minimum;
    const wait = /^\d+$/.test(header)
      ? Number(header) * 1000
      : Date.parse(header) - Date.now();
    return Number.isFinite(wait)
      ? Math.max(minimum, Math.min(wait, 365 * 86_400_000))
      : minimum;
  },
};

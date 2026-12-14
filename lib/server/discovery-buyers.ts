import { discoveryQuerySchema, type DiscoveryQuery } from "../discovery/types";
import { localCity } from "../discovery/city-names";
import { localTerms, marketLanguage, nicheKey } from "../discovery/language";
import {
  activeRequest,
  radarScores,
  radarSourceLabels,
  type Opportunity,
} from "../radar/model";
import { buyerSource, internationalRequests } from "../radar/international";
import { lookupCategory } from "./discovery-open-map";
import { businessWords } from "./discovery-website-match";
import { radarPool, requireRadar, servicesFor } from "./radar";
import { checked, limit, service, type Workspace } from "./session";

const market = discoveryQuerySchema.pick({
  industry: true,
  city: true,
  country: true,
  language: true,
});
type BuyerQuery = Pick<
  DiscoveryQuery,
  "industry" | "city" | "country" | "language"
>;
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function cityName(city: string, country: string) {
  const name = businessWords(localCity(country, city));
  return country === "US" && (name === "nyc" || name === "new york city")
    ? "new york"
    : name;
}

// Public tenders often have no structured industry. Match whole phrases in
// the notice and buyer details, never a substring or just an agency service.
export function buyerMatches(query: BuyerQuery) {
  const [locality, region] = query.city.split(",");
  const city = cityName(locality, query.country);
  const languages = new Set([
    marketLanguage(query.country),
    marketLanguage(query.country, query.language),
  ]);
  const countries = [
    query.country,
    countryNames.of(query.country) ?? query.country,
    ...Array.from(
      languages,
      (language) =>
        new Intl.DisplayNames([language], { type: "region" }).of(
          query.country,
        ) ?? query.country,
    ),
    ...(query.country === "GB"
      ? ["UK"]
      : query.country === "US"
        ? ["USA", "United States of America"]
        : []),
  ].map(businessWords);
  const category = lookupCategory(query.industry);
  const key = nicheKey(query.industry);
  const terms = [
    ...new Set(
      [
        query.industry,
        category.directory,
        ...(key
          ? [...languages].flatMap((language) => localTerms(key, language))
          : []),
        ...(category.aliases ?? []),
      ]
        .map(businessWords)
        .filter(Boolean),
    ),
  ];
  return (row: Opportunity) => {
    if (
      !city ||
      !row.location ||
      !row.country ||
      !countries.includes(businessWords(row.country))
    )
      return false;
    const [place, state] = row.location.split(",");
    if (cityName(place, query.country) !== city) return false;
    if (
      region &&
      state &&
      /^[a-z]{2}$/i.test(state.trim()) &&
      !countries.includes(businessWords(state)) &&
      businessWords(state) !== businessWords(region)
    )
      return false;
    const texts = [
      row.industry,
      row.buyer,
      row.title,
      row.service,
      row.summary,
      row.evidence,
    ].map((value) => " " + businessWords(value ?? "") + " ");
    return terms.some((term) =>
      texts.some((text) => text.includes(" " + term + " ")),
    );
  };
}

// Cache only public tender ids. Search terms, workspace submissions and saved
// status are always matched separately within the authorized Radar pool.
const recent = new Map<
  string,
  { expires: number; pending: Promise<Set<string>> }
>();
async function checkPublicRequests(input: BuyerQuery) {
  const source = buyerSource(input.country);
  if (!source) return;
  const label = radarSourceLabels[source];
  const key =
    source === "ted" ? input.country : "BR:" + input.city.toLowerCase();
  const now = Date.now();
  let cached = recent.get(key);
  if (!cached || cached.expires <= now) {
    const refresh = async () => {
      const results = await internationalRequests(
        input.country,
        input.city,
        new Date(now).toISOString(),
      );
      const records = new Map(results.map((item) => [item.external_id, item]));
      if (records.size) {
        checked(
          await service()
            .from("radar_opportunities")
            .upsert([...records.values()], {
              onConflict: "workspace_id,source,external_id",
            }),
        );
      }
      return new Set(records.keys());
    };
    for (const [k, entry] of recent) {
      if (entry.expires <= now || recent.size >= 64) recent.delete(k);
    }
    cached = { expires: now + 10 * 60_000, pending: refresh() };
    recent.set(key, cached);
  }
  try {
    const ids = await cached.pending;
    return {
      source,
      ids,
      note:
        label +
        (source === "ted"
          ? " checked up to 100 open web service notices in this country."
          : " checked up to 50 open notices in this municipality."),
    };
  } catch {
    if (recent.get(key) === cached) recent.delete(key);
    return {
      source,
      note:
        label +
        " could not refresh. Showing previously verified Radar results.",
    };
  }
}

export async function discoverBuyers(w: Workspace, raw: unknown) {
  requireRadar(w);
  const input = market.parse(raw);
  const matches = buyerMatches(input);
  await limit("radar-read:" + w.id, 120, 60);
  const feed = await checkPublicRequests(input);
  const now = Date.now();
  // Apply the market to the full authorized active pool before taking a page.
  const { rows, marks } = await radarPool(w.id, now);
  const services = servicesFor(w);
  const found = rows
    .filter(
      (row) =>
        activeRequest(row, now) &&
        matches(row) &&
        (!feed?.ids ||
          row.source !== feed.source ||
          feed.ids.has(row.external_id)),
    )
    .map((row) => {
      const mark = marks.get(row.id);
      return {
        id: row.id,
        title: row.title,
        buyer: row.buyer,
        service: row.service,
        website: row.website,
        source: row.source,
        sourceUrl: row.source_url,
        evidence: row.evidence,
        deadline: row.deadline,
        verifiedAt: row.verified_at,
        location: row.location,
        country: row.country,
        budget_min: row.budget_min,
        budget_max: row.budget_max,
        budget_estimate: row.budget_estimate,
        currency: row.currency,
        saved: mark?.saved ?? false,
        prospectId: mark?.prospect_id ?? null,
        intent: radarScores(row, services, now).intent,
      };
    })
    .sort(
      (a, b) =>
        b.intent - a.intent ||
        (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") ||
        a.id.localeCompare(b.id),
    );
  return {
    results: found.slice(0, 20),
    total: found.length,
    ...(feed && { coverage: feed.note }),
  };
}

export type BuyerResults = Awaited<ReturnType<typeof discoverBuyers>>;
export type BuyerResult = BuyerResults["results"][number];

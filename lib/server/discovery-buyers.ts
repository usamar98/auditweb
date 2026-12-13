import { discoveryQuerySchema, type DiscoveryQuery } from "../discovery/types";
import { activeRequest, radarScores, type Opportunity } from "../radar/model";
import { lookupCategory } from "./discovery-open-map";
import { businessWords } from "./discovery-website-match";
import { radarPool, requireRadar, servicesFor } from "./radar";
import { limit, type Workspace } from "./session";

const market = discoveryQuerySchema.pick({
  industry: true,
  city: true,
  country: true,
});
type BuyerQuery = Pick<DiscoveryQuery, "industry" | "city" | "country">;
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function cityName(city: string, country: string) {
  const name = businessWords(city);
  return country === "US" && (name === "nyc" || name === "new york city")
    ? "new york"
    : name;
}

// Public tenders often have no structured industry. Match whole phrases in
// the notice and buyer details, never a substring or just an agency service.
export function buyerMatches(query: BuyerQuery) {
  const [locality, region] = query.city.split(",");
  const city = cityName(locality, query.country);
  const countries = [
    query.country,
    countryNames.of(query.country) ?? query.country,
    ...(query.country === "GB"
      ? ["UK"]
      : query.country === "US"
        ? ["USA", "United States of America"]
        : []),
  ].map(businessWords);
  const category = lookupCategory(query.industry);
  const terms = [
    ...new Set(
      [
        query.industry,
        category.directory,
        ...("aliases" in category ? category.aliases : []),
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

export async function discoverBuyers(w: Workspace, raw: unknown) {
  requireRadar(w);
  const input = market.parse(raw);
  const matches = buyerMatches(input);
  await limit("radar-read:" + w.id, 120, 60);
  const now = Date.now();
  // Apply the market to the full authorized active pool before taking a page.
  const { rows, marks } = await radarPool(w.id, now);
  const services = servicesFor(w);
  const found = rows
    .filter((row) => activeRequest(row, now) && matches(row))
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
  return { results: found.slice(0, 20), total: found.length };
}

export type BuyerResults = Awaited<ReturnType<typeof discoverBuyers>>;
export type BuyerResult = BuyerResults["results"][number];

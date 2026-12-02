import { z } from "zod";
import {
  discoveryQuerySchema,
  type DiscoveryQuery,
  type DiscoverySearchResult,
  type Opportunity,
} from "../discovery/types";
import { HttpError } from "./http";
import { checked, limit, service, type Workspace } from "./session";
import {
  checkLinkedSites,
  listingOpportunity,
  rankOpportunities,
} from "./discovery-evidence";
import {
  lookupCategory,
  resolveCity,
  searchOpenMap,
} from "./discovery-open-map";
import { searchOverture } from "./discovery-overture";
import { issueOpportunity } from "./discovery-market-proof";

const listing = z.object({
  title: z.string().trim().min(1),
  url: z.string().nullish(),
  category: z.string().nullish(),
  address: z.string().nullish(),
  place_id: z.string().nullish(),
  cid: z.string().nullish(),
  rating: z
    .object({
      value: z.number().min(0).max(5).nullish(),
      votes_count: z.number().int().nonnegative().nullish(),
    })
    .nullish(),
});

export function directoryListing(
  item: unknown,
  input: DiscoveryQuery,
  checkedAt: string,
) {
  const parsed = listing.safeParse(item);
  if (!parsed.success) return null;
  const v = parsed.data;
  if (!v.place_id && !v.cid) return null;
  const sourceUrl = v.place_id
    ? "https://www.google.com/maps/search/?" +
      new URLSearchParams({
        api: "1",
        query: v.title,
        query_place_id: v.place_id,
      })
    : "https://maps.google.com/?cid=" + encodeURIComponent(v.cid!);
  return listingOpportunity({
    id: "dataforseo:" + (v.place_id || v.cid),
    name: v.title.slice(0, 300),
    links: [v.url],
    sourceUrl,
    checkedAt,
    source: "dataforseo",
    industry: (v.category || input.industry).slice(0, 300),
    location: (v.address || [input.city, input.country].join(", ")).slice(
      0,
      600,
    ),
    rating: v.rating?.value,
    reviewCount: v.rating?.votes_count,
  });
}

async function searchDirectory(input: DiscoveryQuery, checkedAt: string) {
  const [city, region] = input.city.split(",").map((s) => s.trim());
  const cityName =
    input.country === "US" && city.toLowerCase() === "new york city"
      ? "New York"
      : city;
  const filters: unknown[] = [
    ["address_info.city", "=", cityName],
    "and",
    ["address_info.country_code", "=", input.country],
  ];
  // A DataForSEO region is not a US postal state code. Resolve the city's coordinates
  // when a user specifies a state so similarly named cities cannot be mixed.
  const center = region ? await resolveCity(input) : null;
  if (input.minRating)
    filters.push("and", ["rating.value", ">=", input.minRating]);
  const credentials =
    process.env.DATAFORSEO_LOGIN + ":" + process.env.DATAFORSEO_PASSWORD;
  const response = await fetch(
    "https://api.dataforseo.com/v3/business_data/business_listings/search/live",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + Buffer.from(credentials).toString("base64"),
      },
      body: JSON.stringify([
        {
          categories: [lookupCategory(input.industry).directory],
          filters,
          limit: 20,
          ...(center && {
            location_coordinate: [center.latitude, center.longitude, 12].join(
              ",",
            ),
          }),
        },
      ]),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    },
  ).catch(() => {
    throw new HttpError(
      503,
      "The licensed business directory is temporarily unavailable.",
    );
  });
  if (!response.ok)
    throw new HttpError(
      503,
      "The licensed business directory is temporarily unavailable.",
    );
  const shape = z.object({
    tasks: z
      .array(
        z.object({
          status_code: z.number(),
          result: z
            .array(z.object({ items: z.array(z.unknown()).nullish() }))
            .nullish(),
        }),
      )
      .min(1),
  });
  const reply = shape.safeParse(await response.json().catch(() => null));
  if (!reply.success || reply.data.tasks[0].status_code !== 20000)
    throw new HttpError(
      502,
      "The directory could not complete this search. Check the niche, city and country.",
    );
  return (reply.data.tasks[0].result?.[0]?.items ?? []).flatMap(
    (v): Opportunity[] => {
      const row = directoryListing(v, input, checkedAt);
      return row ? [row] : [];
    },
  );
}

export async function searchOpenSources(
  primary: () => Promise<Opportunity[]>,
  secondary: () => Promise<Opportunity[]>,
) {
  let first: Opportunity[] | null = null;
  try {
    first = await primary();
  } catch {
    /* The independent map directory can still serve this search. */
  }
  if (first?.length) return { provider: "overture" as const, rows: first };
  try {
    const rows = await secondary();
    return { provider: "openstreetmap" as const, rows };
  } catch (error) {
    if (first) return { provider: "overture" as const, rows: first };
    throw error;
  }
}

export async function discover(
  workspace: Pick<Workspace, "id">,
  raw: unknown,
  options: { scheduled?: boolean } = {},
): Promise<DiscoverySearchResult> {
  const input = discoveryQuerySchema.parse(raw);
  const plans = checked(
    await service().rpc("active_plan", { wid: workspace.id }),
  );
  const plan = Array.isArray(plans) ? plans[0] : plans;
  const licensed = Boolean(
    plan.discovery_limit &&
    process.env.DATAFORSEO_LOGIN &&
    process.env.DATAFORSEO_PASSWORD &&
    process.env.DATAFORSEO_LICENSE_CONFIRMED === "true",
  );
  if (options.scheduled && !plan.discovery_limit)
    throw new HttpError(402, "Market watches require a paid plan.");
  if (input.minRating && !licensed)
    throw new HttpError(
      422,
      "The open map directory has no customer ratings. Clear the rating filter to search this source.",
    );
  lookupCategory(input.industry);
  const city = licensed ? null : await resolveCity(input);
  let provider: Opportunity["source"] = licensed ? "dataforseo" : "overture";
  const checkedAt = new Date().toISOString();
  // Bound unsuccessful attempts without consuming a trial search during a map outage.
  await limit("discovery-burst:" + workspace.id, 5, 60);
  const monthlyBudget = () =>
    limit(
      "discovery:" + workspace.id + ":" + checkedAt.slice(0, 7),
      plan.discovery_limit || 3,
      32 * 86400,
    );
  if (licensed) await monthlyBudget();
  let fetched: Opportunity[];
  if (!city) {
    fetched = await searchDirectory(input, checkedAt);
  } else {
    const open = await searchOpenSources(
      () => searchOverture(input, city, checkedAt),
      () => searchOpenMap(input, city, checkedAt),
    );
    fetched = open.rows;
    provider = open.provider;
  }
  if (!licensed) await monthlyBudget();
  checked(
    await service().from("api_usage").insert({
      workspace_id: workspace.id,
      provider,
      operation: "listing search",
      units: 1,
    }),
  );
  const unique = [...new Map(fetched.map((row) => [row.id, row])).values()];
  const results = options.scheduled
    ? rankOpportunities(unique)
    : await checkLinkedSites(unique);
  const market = {
    industry: input.industry,
    city: input.city,
    country: input.country,
  };
  const coverage =
    provider === "overture"
      ? "Up to 20 matching public listings from sampled neighbourhoods near the city centre."
      : provider === "openstreetmap"
        ? "Up to 20 mapped businesses within 12 km of the city centre."
        : "Up to 20 matching listings from the licensed business directory.";
  return {
    provider,
    checkedAt,
    marketLabel: city?.label || [input.city, input.country].join(", "),
    coverage,
    results: results.map((row) =>
      issueOpportunity(workspace.id, { ...row, market }),
    ),
  };
}

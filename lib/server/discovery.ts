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
import { combineRegister, searchRegister } from "./discovery-registers";
import { listingRecord, visibleContacts } from "./discovery-contacts";
import { issueOpportunity } from "./discovery-market-proof";
import { checkGoogleMaps } from "./discovery-google-maps";
import {
  directoryAuthorization,
  directoryConfigured,
} from "./discovery-config";
import { suggestWebsites } from "./discovery-website-match";
import { DISCOVERY_RESULT_LIMIT } from "../discovery/limits";
import {
  collectBusinesses,
  distanceKm,
  listingCityName,
  matchesCity,
  type CityCenter,
} from "./discovery-geo";

const listing = z.object({
  title: z.string().trim().min(1),
  url: z.string().nullish(),
  category: z.string().nullish(),
  phone: z.string().nullish().catch(null),
  email: z.string().nullish().catch(null),
  address: z.string().nullish(),
  address_info: z
    .object({
      city: z.string().nullish(),
      country_code: z.string().nullish(),
    })
    .nullish(),
  place_id: z.string().nullish(),
  cid: z.string().nullish(),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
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
  center?: CityCenter,
) {
  const parsed = listing.safeParse(item);
  if (!parsed.success) return null;
  const v = parsed.data;
  if (!v.place_id && !v.cid) return null;
  const point =
    v.latitude != null && v.longitude != null
      ? { latitude: v.latitude, longitude: v.longitude }
      : undefined;
  const distance = center && point ? distanceKm(center, point) : undefined;
  if (input.radiusKm === null) {
    if (
      v.address_info?.country_code?.toUpperCase() !== input.country ||
      !matchesCity(input, center, v.address_info.city, point)
    )
      return null;
  } else if (center && (distance === undefined || distance > input.radiusKm))
    return null;
  const sourceUrl = v.place_id
    ? "https://www.google.com/maps/search/?" +
      new URLSearchParams({
        api: "1",
        query: v.title,
        query_place_id: v.place_id,
      })
    : "https://maps.google.com/?cid=" + encodeURIComponent(v.cid!);
  const row = listingOpportunity({
    id: "dataforseo:" + (v.place_id || v.cid),
    name: v.title.slice(0, 300),
    links: [v.url],
    coordinates: point,
    phones: [v.phone],
    emails: [v.email],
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
  if (row && distance !== undefined) row.distanceKm = distance;
  return row;
}

export async function searchDirectory(
  input: DiscoveryQuery,
  center: CityCenter,
  checkedAt: string,
  businessName?: string,
) {
  const filters: unknown[] = [
    ["address_info.country_code", "=", input.country],
  ];
  if (input.radiusKm === null)
    filters.push("and", [
      "address_info.city",
      "=",
      listingCityName(input, center),
    ]);
  if (input.minRating)
    filters.push("and", ["rating.value", ">=", input.minRating]);
  const response = await fetch(
    "https://api.dataforseo.com/v3/business_data/business_listings/search/live",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: directoryAuthorization(),
      },
      body: JSON.stringify([
        {
          title: businessName?.slice(0, 200),
          categories: businessName
            ? undefined
            : [lookupCategory(input.industry).directory],
          filters,
          limit: businessName ? 10 : DISCOVERY_RESULT_LIMIT,
          location_coordinate: businessName
            ? [center.latitude.toFixed(6), center.longitude.toFixed(6), 1].join(
                ",",
              )
            : input.radiusKm === null
              ? undefined
              : [center.latitude, center.longitude, input.radiusKm].join(","),
        },
      ]),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
      redirect: "error",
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
      const row = directoryListing(v, input, checkedAt, center);
      return row ? [row] : [];
    },
  );
}

type SearchBatch = {
  provider: Opportunity["source"];
  rows: Opportunity[];
  alsoChecked?: Opportunity[];
};
async function fullestSource(
  primary: () => Promise<SearchBatch>,
  secondary: () => Promise<SearchBatch>,
): Promise<SearchBatch> {
  let first: SearchBatch | undefined;
  try {
    first = await primary();
    first = {
      ...first,
      rows: collectBusinesses(first.rows, DISCOVERY_RESULT_LIMIT),
    };
  } catch {
    /* An independent source can still serve this search. */
  }
  if (first?.rows.length === DISCOVERY_RESULT_LIMIT) return first;
  try {
    const next = await secondary();
    const rows = collectBusinesses(next.rows, DISCOVERY_RESULT_LIMIT);
    if (!first) return { ...next, rows };
    const [selected, other] =
      first.rows.length >= rows.length
        ? [first, { ...next, rows }]
        : [{ ...next, rows }, first];
    // Sparse searches already called a second source. Its links can help
    // without another billed lookup or altering the signed primary record.
    const alsoChecked = [
      ...(selected.alsoChecked ?? []),
      ...other.rows,
      ...(other.alsoChecked ?? []),
    ].filter((item) => item.url);
    return alsoChecked.length ? { ...selected, alsoChecked } : selected;
  } catch (error) {
    if (first) return first;
    throw error;
  }
}

export function searchOpenSources(
  primary: () => Promise<Opportunity[]>,
  secondary: () => Promise<Opportunity[]>,
) {
  return fullestSource(
    async () => ({ provider: "overture", rows: await primary() }),
    async () => ({ provider: "openstreetmap", rows: await secondary() }),
  );
}

export async function discoveryAccess(wid: string, checkedAt: string) {
  const plans = checked(await service().rpc("active_plan", { wid }));
  const plan = Array.isArray(plans) ? plans[0] : plans;
  const licensed = Boolean(plan.discovery_limit && directoryConfigured());
  const monthlyBudget = () =>
    limit(
      "discovery:" + wid + ":" + checkedAt.slice(0, 7),
      plan.discovery_limit || 3,
      32 * 86400,
    );
  return { plan, licensed, monthlyBudget };
}

export async function discover(
  workspace: Pick<Workspace, "id">,
  raw: unknown,
  options: { scheduled?: boolean } = {},
): Promise<DiscoverySearchResult> {
  const input = discoveryQuerySchema.parse(raw);
  const checkedAt = new Date().toISOString();
  const { plan, licensed, monthlyBudget } = await discoveryAccess(
    workspace.id,
    checkedAt,
  );
  if (options.scheduled && !plan.discovery_limit)
    throw new HttpError(402, "Market watches require a paid plan.");
  if (input.minRating && !licensed)
    throw new HttpError(
      422,
      "The open map directory has no customer ratings. Clear the rating filter to search this source.",
    );
  lookupCategory(input.industry);
  const city = await resolveCity(input);
  // Bound unsuccessful attempts without consuming a trial search during a map outage.
  await limit("discovery-burst:" + workspace.id, 5, 60);
  if (licensed) await monthlyBudget();
  const searchPublic = () =>
    searchOpenSources(
      () => searchOverture(input, city, checkedAt),
      () => searchOpenMap(input, city, checkedAt),
    );
  const searchLicensed = async (): Promise<SearchBatch> => ({
    provider: "dataforseo",
    rows: await searchDirectory(input, city, checkedAt),
  });
  // Rating filters require licensed records. Other sparse searches can use
  // an independent source, preserving a single verifiable directory baseline.
  const baseline = !licensed
    ? searchPublic()
    : input.minRating
      ? searchLicensed()
      : fullestSource(searchLicensed, searchPublic);
  // Weekly watches compare a single provider's baseline. Country registers
  // supplement interactive searches without altering that comparison.
  const [base, register] = await Promise.all([
    baseline.then(
      (batch) => ({ batch }),
      (error: unknown) => ({ error }),
    ),
    options.scheduled ? undefined : searchRegister(input, city, checkedAt),
  ]);
  const fallback = register?.rows[0]?.source;
  if ("error" in base && !fallback) throw base.error;
  const batch = "batch" in base ? base.batch : undefined;
  const provider = batch?.provider ?? fallback!;
  const alsoChecked = batch?.alsoChecked;
  if (!licensed) await monthlyBudget();
  const unique = combineRegister(batch?.rows ?? [], register?.rows ?? []);
  const { rows: leads, stats: maps } = await checkGoogleMaps(
    unique,
    input,
    city,
    licensed && !options.scheduled,
  );
  const searchUsage = {
    workspace_id: workspace.id,
    provider: licensed ? "dataforseo" : provider,
    operation: "listing search",
    units: 1,
  };
  const usage = maps?.attempted
    ? [
        searchUsage,
        {
          workspace_id: workspace.id,
          provider: "dataforseo",
          operation: "Google Maps live lookup",
          units: maps.attempted,
        },
      ]
    : searchUsage;
  checked(await service().from("api_usage").insert(usage));
  const results = options.scheduled
    ? rankOpportunities(leads.map(listingRecord))
    : rankOpportunities(
        await visibleContacts(workspace.id, await checkLinkedSites(leads)),
      );
  const market = {
    industry: input.industry,
    city: input.city,
    country: input.country,
    radiusKm: input.radiusKm,
  };
  const coverage =
    (input.radiusKm === null
      ? `Up to ${DISCOVERY_RESULT_LIMIT} city matches without a distance limit. `
      : `Up to ${DISCOVERY_RESULT_LIMIT} matches within ${input.radiusKm} km of the city centre. `) +
    (!batch
      ? "Map directories were unavailable."
      : provider === "overture"
        ? "Public listings are sampled across the area."
        : provider === "openstreetmap"
          ? "Coverage follows mapped businesses."
          : "Coverage follows the licensed business directory.") +
    (register ? " " + register.coverage : "");
  return {
    provider,
    checkedAt,
    marketLabel: city.label,
    coverage,
    ...(maps && { maps }),
    ...(!options.scheduled &&
      alsoChecked?.length && {
        websiteSuggestions: suggestWebsites(results, alsoChecked),
      }),
    results: results.map((row) =>
      issueOpportunity(workspace.id, { ...row, market }),
    ),
  };
}

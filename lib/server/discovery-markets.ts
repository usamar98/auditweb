import { z } from "zod";
import {
  DEFAULT_DISCOVERY_RADIUS_KM,
  DISCOVERY_RADII_KM,
  DISCOVERY_RESULT_LIMIT,
} from "../discovery/limits";
import type { DiscoveryHub, DiscoveryWin } from "../discovery/market-types";
import { discoveryQuerySchema } from "../discovery/types";
import {
  contactItems,
  listingRecord,
  savedLeadContacts,
} from "./discovery-contacts";
import { discover } from "./discovery";
import {
  issueOpportunity,
  opportunitySnapshot,
  verifiedOpportunity,
} from "./discovery-market-proof";
import { HttpError, uuid } from "./http";
import { checked, required, service, type Workspace } from "./session";

const searchMarket = discoveryQuerySchema.pick({
  industry: true,
  city: true,
  country: true,
  radiusKm: true,
});
// The watch RPC and scheduled jobs use the fixed numeric distances.
const watchedMarket = searchMarket.extend({
  radiusKm: z.literal(DISCOVERY_RADII_KM).default(DEFAULT_DISCOVERY_RADIUS_KM),
});
const listingId = z.string().min(1).max(320);
const byId = z.object({ id: uuid });
const signedItem = z
  .object({ saveToken: z.string().min(1).max(90) })
  .passthrough();
const winsFields = "id,name,industry,location,url";
const pageSize = 40;

function isMissingMigration(error: { code?: string } | null) {
  return (
    !!error &&
    ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code || "")
  );
}

function checkMutation<T>(result: {
  data: T;
  error: { message: string; code?: string } | null;
}) {
  if (isMissingMigration(result.error))
    throw new HttpError(
      503,
      "Discovery storage is awaiting the database update.",
    );
  if (result.error?.message === "Discovery watches require paid access")
    throw new HttpError(402, "Weekly market watches require paid access.");
  if (result.error?.message === "Discovery watch limit reached")
    throw new HttpError(
      409,
      "You can watch up to five markets. Remove a watch to add another.",
    );
  return checked(result);
}

function winWithCity(
  row: Omit<DiscoveryWin, "city" | "country" | "radiusKm">,
): DiscoveryWin {
  const location = row.location?.trim() || "";
  // The pipeline location is free text. Street addresses and multi-part
  // locations need an explicit city before looking up a different market.
  const city =
    /^[\p{L}][\p{L}'’ .-]{1,70}$/u.test(location) &&
    !/\b(?:st(?:reet)?|rd|road|ave(?:nue)?|drive|suite|blvd|lane)\.?$/i.test(
      location,
    )
      ? location
      : null;
  return { ...row, city, country: null };
}

export async function discoveryHub(
  w: Workspace,
  options?: unknown,
): Promise<DiscoveryHub> {
  const { page, ids } = z
    .object({
      page: z.coerce.number().int().min(1).max(10000).catch(1),
      ids: z.array(listingId).max(75).default([]),
    })
    .parse(typeof options === "number" ? { page: options } : options || {});
  const db = service();
  const [marketsQuery, savedQuery, winsQuery] = await Promise.all([
    db
      .from("discovery_markets")
      // The preceding schema has the same rows without radius_km.
      .select("*")
      .eq("workspace_id", w.id)
      .order("created_at", { ascending: false })
      .limit(5),
    db
      .from("discovery_saved")
      .select("listing_id,opportunity,prospect_id", { count: "exact" })
      .eq("workspace_id", w.id)
      .order("created_at", { ascending: false })
      .order("listing_id")
      .range((page - 1) * pageSize, page * pageSize - 1),
    db
      .from("prospects")
      .select(winsFields)
      .eq("workspace_id", w.id)
      .eq("status", "Won")
      .order("updated_at", { ascending: false })
      .limit(100),
  ]);
  const wins = (checked(winsQuery) || []).map(winWithCity);
  if (
    isMissingMigration(marketsQuery.error) ||
    isMissingMigration(savedQuery.error)
  )
    return {
      storageReady: false,
      savedPage: page,
      savedTotal: 0,
      saved: [],
      matches: [],
      markets: [],
      wins,
      membership: {},
    };
  const markets = (checked(marketsQuery) || []).map((r) => ({
    id: String(r.id),
    industry: String(r.industry),
    city: String(r.city),
    country: String(r.country),
    radiusKm: watchedMarket.shape.radiusKm.parse(r.radius_km),
    lastCheckedAt: r.last_checked_at,
    nextCheckAt: r.next_check_at,
    lastError: r.last_error,
    newCount: r.new_count,
  }));
  const saved = (checked(savedQuery) || []).map((r) => ({
    ...issueOpportunity(w.id, opportunitySnapshot(r.opportunity)),
    prospectId: r.prospect_id as string | null,
  }));
  const [hitsQuery, winMarketsQuery] = await Promise.all([
    markets.length
      ? db
          .from("discovery_market_hits")
          .select("market_id,opportunity,first_seen_at")
          .in(
            "market_id",
            markets.map((m) => m.id),
          )
          .eq("is_new", true)
          .order("first_seen_at", { ascending: false })
          .order("listing_id")
          .limit(40)
      : Promise.resolve({ data: [], error: null }),
    wins.length
      ? db
          .from("discovery_saved")
          .select("prospect_id,market:opportunity->market")
          .eq("workspace_id", w.id)
          .in(
            "prospect_id",
            wins.map((win) => win.id),
          )
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  const hits = checked(hitsQuery) || [];
  const knownMarkets = new Map<string, z.infer<typeof searchMarket>>();
  for (const row of checked(winMarketsQuery) || []) {
    const market = searchMarket.safeParse(row.market);
    if (market.success && !knownMarkets.has(row.prospect_id))
      knownMarkets.set(row.prospect_id, market.data);
  }
  const matches = hits.map((r) => ({
    marketId: r.market_id,
    firstSeenAt: r.first_seen_at,
    opportunity: issueOpportunity(w.id, opportunitySnapshot(r.opportunity)),
  }));
  const visibleIds = [
    ...new Set([...ids, ...matches.map((m) => m.opportunity.id)]),
  ];
  const membership = Object.fromEntries(
    saved.map((s) => [s.id, { prospectId: s.prospectId, url: s.url }]),
  );
  if (visibleIds.length) {
    const rows =
      checked(
        await db
          .from("discovery_saved")
          .select("listing_id,prospect_id,website:opportunity->>url")
          .eq("workspace_id", w.id)
          .in("listing_id", visibleIds),
      ) || [];
    for (const row of rows)
      membership[row.listing_id] = {
        prospectId: row.prospect_id,
        url: row.website,
      };
  }
  // A correction lives on the prospect. Include every visible profile,
  // even outside the pipeline page, and leave signed source records intact.
  const idsOnPage = [
    ...new Set(
      Object.values(membership).flatMap((r) =>
        r.prospectId ? [r.prospectId] : [],
      ),
    ),
  ];
  const [contacts, profiles] = await Promise.all([
    savedLeadContacts(w.id, idsOnPage),
    idsOnPage.length
      ? db
          .from("prospects")
          .select("id,url")
          .eq("workspace_id", w.id)
          .in("id", idsOnPage)
          .then(required)
      : [],
  ]);
  const sites = new Map(profiles.map((p) => [p.id, p.url]));
  for (const entry of Object.values(membership)) {
    if (entry.prospectId) entry.url = sites.get(entry.prospectId) || entry.url;
  }
  return {
    storageReady: true,
    contacts,
    savedPage: page,
    savedTotal: savedQuery.count || 0,
    membership,
    markets,
    saved,
    matches,
    wins: wins.map((win) => {
      const market = knownMarkets.get(win.id);
      return market
        ? {
            ...win,
            city: market.city,
            country: market.country,
            industry: market.industry,
            radiusKm: market.radiusKm,
          }
        : win;
    }),
  };
}

function storageSnapshot(wid: string, opportunity: z.infer<typeof signedItem>) {
  const item = verifiedOpportunity(wid, opportunity, opportunity.saveToken);
  if (
    (item.source === "dataforseo" || item.googleMaps) &&
    process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true"
  )
    throw new HttpError(403, "Licensed storage is disabled.");
  return item;
}

export async function watchMarket(w: Workspace, raw: unknown) {
  const input = watchedMarket
    .extend({
      baseline: z.array(signedItem).max(DISCOVERY_RESULT_LIMIT).default([]),
    })
    .parse(raw);
  const baseline = input.baseline.map((row) =>
    listingRecord(storageSnapshot(w.id, row)),
  );
  // Register hits may have displaced map entries at the page limit. Let the
  // first scheduled lookup establish a full baseline for mixed searches.
  const matchesMarket = baseline.every(
    (item) =>
      ["dataforseo", "overture", "openstreetmap"].includes(item.source) &&
      item.market?.industry.toLowerCase() === input.industry.toLowerCase() &&
      item.market?.city.toLowerCase() === input.city.toLowerCase() &&
      item.market?.country === input.country &&
      item.market.radiusKm === input.radiusKm &&
      Date.parse(item.checkedAt) > Date.now() - 86400_000,
  );
  const id = checkMutation(
    await service().rpc("watch_discovery_market", {
      wid: w.id,
      niche: input.industry,
      locality: input.city,
      nation: input.country,
      distance_km: input.radiusKm,
      baseline: matchesMarket ? baseline : [],
    }),
  );
  return { id };
}

export async function unwatchMarket(w: Workspace, raw: unknown) {
  const { id } = byId.parse(raw);
  checkMutation(
    await service()
      .from("discovery_markets")
      .delete()
      .eq("workspace_id", w.id)
      .eq("id", id),
  );
  return { id };
}

export async function saveOpportunity(w: Workspace, raw: unknown) {
  const { opportunity } = z.object({ opportunity: signedItem }).parse(raw);
  const item = storageSnapshot(w.id, opportunity);
  const db = service(),
    args = { wid: w.id, item: listingRecord(item) };
  const advertiser = item.id.startsWith("sponsored-ad:");
  let result = advertiser
    ? await db.rpc("save_researched_opportunity", args)
    : await db.rpc("save_discovery_lead", {
        ...args,
        contacts: contactItems(w.id, item.contacts ?? []),
      });
  if (!advertiser && result.error?.code === "PGRST202")
    result = await db.rpc("save_researched_opportunity", args);
  if (result.error?.code === "23505")
    throw new HttpError(
      409,
      "The newly listed website belongs to another prospect. Review both business profiles.",
    );
  return checkMutation(
    result.error?.code === "PGRST202"
      ? await db.rpc("save_discovery_opportunity", args)
      : result,
  ) as { id: string; prospectId: string | null };
}

export async function unsaveOpportunity(w: Workspace, raw: unknown) {
  const { id } = z.object({ id: listingId }).parse(raw);
  checkMutation(
    await service()
      .from("discovery_saved")
      .delete()
      .eq("workspace_id", w.id)
      .eq("listing_id", id),
  );
  return { id };
}

function businessHost(url: string | null) {
  try {
    return new URL(url || "").hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function similarOpportunities(w: Workspace, raw: unknown) {
  const input = searchMarket
    .partial({ industry: true, city: true })
    .extend({ id: uuid, language: discoveryQuerySchema.shape.language })
    .parse(raw);
  const seed = winWithCity(
    required(
      await service()
        .from("prospects")
        .select(winsFields)
        .eq("workspace_id", w.id)
        .eq("status", "Won")
        .eq("id", input.id)
        .maybeSingle(),
    ),
  );
  const industry = input.industry || seed.industry?.trim();
  const city = input.city || seed.city;
  if (!industry || !city)
    throw new HttpError(400, "Choose a niche and city for this client search.");
  const result = await discover(w, {
    industry,
    city,
    country: input.country,
    language: input.language,
    radiusKm: input.radiusKm,
  });
  const seedHost = businessHost(seed.url);
  const seedName = seed.name.trim().toLowerCase();
  return {
    ...result,
    results: result.results.filter(
      (item) =>
        !(seedHost && businessHost(item.url) === seedHost) &&
        item.name.trim().toLowerCase() !== seedName,
    ),
  };
}

const claim = z.object({
  id: uuid,
  wid: uuid,
  ticket: uuid,
  ...watchedMarket.shape,
});

export async function refreshDiscoveryMarkets() {
  const db = service();
  async function refreshOne() {
    const response = await db.rpc("claim_discovery_market_radius");
    if (isMissingMigration(response.error)) return false;
    const next = checked(response);
    if (!next) return false;
    const job = claim.parse(next);
    const completion: {
      mid: string;
      ticket: string;
      items: unknown[];
      problem: string | null;
      source_name: string | null;
    } = {
      mid: job.id,
      ticket: job.ticket,
      items: [],
      problem: null,
      source_name: null,
    };
    try {
      const lookup = await discover({ id: job.wid }, job, { scheduled: true });
      completion.source_name = lookup.provider;
      completion.items = lookup.results.map(opportunitySnapshot);
    } catch (error) {
      completion.problem =
        error instanceof HttpError
          ? error.message
          : "The market search could not be completed.";
    }
    return !!checked(await db.rpc("finish_discovery_market", completion));
  }
  const results = await Promise.all([refreshOne(), refreshOne()]);
  return results.filter(Boolean).length;
}

import { z } from "zod";
import { marketLanguage } from "../discovery/language";
import { discoveryQuerySchema, type Opportunity } from "../discovery/types";
import {
  checkAdLanding,
  directAdLandingUrl,
  type AdLandingCheck,
} from "../agency/ad-landing";
import { adSearchConfigured, type AdSearchInput } from "../agency/ad-source";
import {
  adPlatformLabels,
  type AdBusiness,
  type AdSearchResponse,
} from "../agency/ad-search-types";
import { searchAdPlatforms } from "../agency/ad-discovery";
import { resolveAdLocation, type AdLocation } from "../agency/ad-location";
import { issueOpportunity } from "./discovery-market-proof";
import { saveOpportunity } from "./discovery-markets";
import { hashToken, HttpError } from "./http";
import { checked, limit, service, type Workspace } from "./session";

const querySchema = discoveryQuerySchema
  .pick({ city: true, country: true, language: true })
  .extend({
    niche: discoveryQuerySchema.shape.industry,
    city: z.string().trim().min(1, "Enter a city or state.").max(120),
    locationKind: z.enum(["city", "state", "auto"]).optional(),
  });
const snapshotPrefix = "sponsored-ad:";
const cache = new Map<
  string,
  { expires: number; result: Promise<AdSearchResponse> }
>();

export async function adSearchAccess(wid: string) {
  const plan = checked(await service().rpc("active_plan", { wid }));
  const maximum =
    Number((Array.isArray(plan) ? plan[0] : plan)?.discovery_limit) || 0;
  return { enabled: adSearchConfigured(), eligible: maximum > 0, maximum };
}

function brief(value: string, limit: number) {
  return value.length <= limit ? value : value.slice(0, limit - 1) + "…";
}

export function adSaveToken(
  wid: string,
  ad: AdBusiness,
  landing: AdLandingCheck | null,
  niche: string,
  location: Pick<AdLocation, "kind" | "label">,
) {
  if (process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true") return null;
  // The advertiser's declared domain can identify the prospect even when the
  // publisher only exposed a tracking link. It is never a substitute landing page.
  const website = directAdLandingUrl("https://" + ad.domain + "/");
  if (!website) return null;
  const evidence: Opportunity["evidence"] = [];
  for (const placement of ad.placements) {
    const name = adPlatformLabels[placement.platform];
    const archive = placement.platform === "transparency";
    const detail = archive
      ? `${ad.business} · Archived creative${placement.lastShown ? ` · Last shown ${placement.lastShown.slice(0, 10)}` : ""}`
      : placement.copy || placement.headline || ad.business;
    evidence.push({
      label: archive ? name + " creative" : "Sponsored " + name + " result",
      detail: brief(detail, 800),
      url: placement.sourceUrl,
      checkedAt: placement.observedAt,
    });
    if (placement.adUrl && placement.adUrl !== placement.sourceUrl) {
      evidence.push({
        label:
          name +
          (placement.adUrlKind === "destination"
            ? " advertised destination"
            : " ad link"),
        detail: brief(placement.headline || detail, 800),
        url: placement.adUrl,
        checkedAt: placement.observedAt,
      });
    }
  }
  if (landing && landing.url) {
    evidence.push({
      label: "Landing-page check",
      detail: landing.summary,
      url: landing.url,
      checkedAt: landing.checkedAt,
    });
    for (const signal of landing.signals.slice(
      0,
      Math.min(6, 10 - evidence.length),
    )) {
      evidence.push({
        label: signal.label,
        detail: brief(signal.value, 800),
        url: landing.url,
        checkedAt: landing.checkedAt,
      });
    }
  }
  const item: Opportunity = {
    id:
      snapshotPrefix +
      hashToken(
        JSON.stringify(
          location.kind === "state"
            ? [ad.id, "state", location.label]
            : [ad.id, location.label],
        ),
      ),
    name: ad.business,
    url: website,
    socialUrl: null,
    industry: niche,
    location:
      (ad.platform === "transparency"
        ? "Business found in search for "
        : "Ad shown in ") +
      location.label +
      (location.kind === "state" ? " (statewide search)" : ""),
    source: "dataforseo",
    sourceUrl: ad.sourceUrl,
    checkedAt: ad.observedAt,
    websiteStatus: "website",
    priority: "review",
    pitchAngle:
      landing?.summary || "Review the advertised offer and its destination.",
    evidence,
    rating: null,
    reviewCount: null,
  };
  return Buffer.from(JSON.stringify(issueOpportunity(wid, item))).toString(
    "base64url",
  );
}

export async function discoverAdvertisers(
  w: Workspace,
  raw: unknown,
): Promise<AdSearchResponse> {
  const input = querySchema.parse(raw);
  const access = await adSearchAccess(w.id);
  if (!access.enabled)
    throw new HttpError(
      503,
      "Live advertiser search needs a configured ad provider. Manual review is available.",
    );
  if (!access.eligible)
    throw new HttpError(
      402,
      "Advertiser search uses the paid workspace discovery allowance.",
    );
  await limit("ad-search-burst:" + w.id, 10, 60);
  const location = await resolveAdLocation(
    input.city,
    input.country,
    input.locationKind,
  );
  const key = hashToken(
    JSON.stringify([
      w.id,
      input.niche.toLowerCase(),
      ...(location.kind === "city"
        ? [location.latitude, location.longitude]
        : ["state", location.locationName]),
      input.country,
      marketLanguage(input.country, input.language),
      process.env.DATAFORSEO_LICENSE_CONFIRMED === "true",
    ]),
  );
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.result;

  const run = async () => {
    // Separate instances also share a short repeat-query guard and an atomic
    // monthly budget with Discover. Both checks happen before the paid API call.
    await limit("ad-search-repeat:" + key, 1, 60);
    const month = new Date().toISOString().slice(0, 7);
    try {
      await limit(
        "discovery:" + w.id + ":" + month,
        access.maximum,
        32 * 86400,
      );
    } catch (error) {
      if (error instanceof HttpError && error.status === 429)
        throw new HttpError(
          429,
          "This workspace has used its discovery allowance for this month.",
        );
      throw error;
    }
    const found = await searchAdPlatforms(input, location);
    const searchedAt = new Date().toISOString();
    checked(
      await service().from("api_usage").insert({
        workspace_id: w.id,
        provider: "dataforseo",
        operation: "sponsored search",
        units: found.requests,
      }),
    );
    if (
      !found.sources.some(
        (source) => source.status === "ok" || source.status === "partial",
      )
    )
      throw new HttpError(
        503,
        "The advertising sources are currently unavailable. Try again later.",
      );
    return {
      location: location.label,
      locationKind: location.kind,
      searchedAt,
      sources: found.sources,
      results: await reviewAds(w.id, input, location, found.businesses),
    };
  };
  const result = run();
  for (const [entry, cached] of cache) {
    if (cached.expires <= Date.now() || cache.size >= 64) cache.delete(entry);
  }
  cache.set(key, { expires: Date.now() + 5 * 60_000, result });
  try {
    return await result;
  } catch (error) {
    if (cache.get(key)?.result === result) cache.delete(key);
    throw error;
  }
}

export async function reviewAds(
  wid: string,
  input: AdSearchInput,
  location: Pick<AdLocation, "kind" | "label">,
  ads: AdBusiness[],
  check = checkAdLanding,
) {
  const results: AdSearchResponse["results"] = [];
  for (let start = 0; start < ads.length; start += 3) {
    const group = await Promise.all(
      ads.slice(start, start + 3).map(async (ad) => {
        const landing = ad.landingUrl
          ? await check(ad.landingUrl, ad.copy)
          : null;
        return {
          ...ad,
          landing,
          saveToken: adSaveToken(wid, ad, landing, input.niche, location),
        };
      }),
    );
    results.push(...group);
  }
  return results;
}

export async function saveAdvertiser(w: Workspace, raw: unknown) {
  const { token } = z
    .object({
      token: z
        .string()
        .min(1)
        .max(65536)
        .regex(/^[A-Za-z0-9_-]+$/),
    })
    .parse(raw);
  if (
    !adSearchConfigured() ||
    process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true"
  )
    throw new HttpError(
      403,
      "Saving ad observations is disabled for this installation.",
    );
  if (!(await adSearchAccess(w.id)).eligible)
    throw new HttpError(
      402,
      "Advertiser search requires a paid discovery allowance.",
    );
  let snapshot;
  try {
    snapshot = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
  } catch {
    throw new HttpError(400, "Refresh the advertiser search before saving.");
  }
  if (
    typeof snapshot?.id !== "string" ||
    !snapshot.id.startsWith(snapshotPrefix) ||
    snapshot.source !== "dataforseo"
  )
    throw new HttpError(400, "Invalid advertiser result.");
  // The shared save verifies the workspace-bound HMAC and expiry before its
  // transactional, prospect-limit-aware RPC writes the observation and prospect.
  return saveOpportunity(w, { opportunity: snapshot });
}

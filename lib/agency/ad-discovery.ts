import { searchAdEngine, type AdSearchInput } from "./ad-source";
import type { AdLocation } from "./ad-location";
import { searchAdTransparency } from "./ad-transparency";
import type {
  AdBusiness,
  AdSourceStatus,
  SponsoredAd,
} from "./ad-search-types";

const engines = ["google", "bing", "yahoo"] as const;
const maxArchiveDomains = 4;
const maxBusinesses = 12;

// Retain each engine's order while giving later engines a place in limited results.
function interleave<T>(groups: T[][]): T[] {
  const items: T[] = [];
  const length = Math.max(0, ...groups.map((group) => group.length));
  for (let index = 0; index < length; index++) {
    for (const group of groups) {
      if (index < group.length) items.push(group[index]);
    }
  }
  return items;
}

function groupAdvertisers(groups: SponsoredAd[][]): AdBusiness[] {
  const byDomain = new Map<string, SponsoredAd[]>();
  for (const ad of interleave(groups)) {
    const matches = byDomain.get(ad.domain);
    if (matches) matches.push(ad);
    else byDomain.set(ad.domain, [ad]);
  }
  const linkedBusinesses = Array.from(byDomain.values()).filter((placements) =>
    placements.some((ad) => ad.adUrl),
  );
  return linkedBusinesses.slice(0, maxBusinesses).map((placements) => {
    const primary =
      placements.find((ad) => ad.landingUrl) ??
      placements.find((ad) => ad.platform !== "transparency") ??
      placements[0];
    const named = placements.find((ad) => ad.business !== ad.domain);
    return {
      ...primary,
      business: named?.business ?? primary.business,
      placements,
    };
  });
}

export async function searchAdPlatforms(
  input: AdSearchInput,
  location: AdLocation,
) {
  let requests = 0;
  const countedFetch: typeof fetch = (...args) => {
    requests++;
    return fetch(...args);
  };
  const search = await Promise.allSettled(
    engines.map((engine) => {
      if (location.kind === "state" && !location.engines.includes(engine))
        return null;
      return searchAdEngine(engine, input, location, countedFetch);
    }),
  );
  const sources: AdSourceStatus[] = search.map((result, i) => ({
    platform: engines[i],
    status:
      result.status === "rejected"
        ? "unavailable"
        : result.value
          ? "ok"
          : "skipped",
  }));
  const successful = search.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
  const sponsored = successful.map((engine) => engine.ads);
  const sponsoredDomains = interleave(sponsored).map((ad) => ad.domain);
  const organicDomains = interleave(
    successful.map((engine) => engine.candidateDomains),
  );
  // Organic results identify candidate businesses only. They become ad evidence
  // only when the separate archive lookup returns a genuine creative for that domain.
  const domains = [
    ...new Set(interleave([sponsoredDomains, organicDomains])),
  ].slice(0, maxArchiveDomains);
  const archive = await Promise.allSettled(
    domains.map((domain) =>
      searchAdTransparency(domain, input.country, location, countedFetch),
    ),
  );
  const previews = archive.flatMap((r) =>
    r.status === "fulfilled" ? r.value : [],
  );
  const failures = archive.filter((r) => r.status === "rejected").length;
  let archiveStatus: AdSourceStatus["status"] = "ok";
  if (!archive.length) archiveStatus = "skipped";
  else if (failures === archive.length) archiveStatus = "unavailable";
  else if (failures) archiveStatus = "partial";
  sources.push({ platform: "transparency", status: archiveStatus });
  return {
    sources,
    businesses: groupAdvertisers([...sponsored, previews]),
    requests,
  };
}

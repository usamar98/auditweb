import type { AdSearchCard } from "../agency/ad-search-types";
import { isBusinessWebsite } from "../research/business-host";
import type { BuyerResult } from "../server/discovery-buyers";
import type { DiscoveryWin } from "./market-types";
import type { Opportunity } from "./types";

export type SourceSelection = { buyers: boolean; ads: boolean };
export type SourceView = "all" | "local" | keyof SourceSelection;
export type SourceLead =
  | { source: "buyers"; item: BuyerResult }
  | { source: "ads"; item: AdSearchCard };

function websiteHost(value: string | null) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (
      !/^https?:$/.test(url.protocol) ||
      !isBusinessWebsite(url) ||
      url.hostname === "sites.google.com"
    )
      return "";
    return url.hostname.replace(/^www\./, "").replace(/\.$/, "");
  } catch {
    return "";
  }
}

// Associate evidence only for a single local listing on a business domain.
// Shared branches stay separate. Never edit the signed source objects.
export function groupDiscovery(
  local: Opportunity[],
  buyers: BuyerResult[],
  ads: AdSearchCard[],
  website: (row: Opportunity) => string | null,
  seed?: DiscoveryWin,
) {
  const bySite = new Map<string, string | null>();
  for (const row of local) {
    const site = websiteHost(website(row));
    if (site) bySite.set(site, bySite.has(site) ? null : row.id);
  }
  const related = new Map<string, SourceLead[]>();
  const separate: SourceLead[] = [];
  const counts = { buyers: 0, ads: 0 };
  const seedHost = websiteHost(seed?.url ?? null);
  function add(lead: SourceLead) {
    const site = websiteHost(
      lead.source === "buyers"
        ? lead.item.website
        : "https://" + lead.item.domain,
    );
    const name =
      lead.source === "buyers" ? lead.item.buyer : lead.item.business;
    if (
      seed &&
      ((site && seedHost === site) ||
        (name && name.trim().toLowerCase() === seed.name.trim().toLowerCase()))
    )
      return;
    counts[lead.source]++;
    const localId = bySite.get(site);
    if (localId) {
      const list = related.get(localId) ?? [];
      list.push(lead);
      related.set(localId, list);
    } else separate.push(lead);
  }
  for (const item of buyers) add({ source: "buyers", item });
  for (const item of ads) add({ source: "ads", item });
  return { related, separate, counts };
}

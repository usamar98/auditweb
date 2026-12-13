import { listingPoint } from "../discovery/lead";
import type { Opportunity, WebsiteSuggestion } from "../discovery/types";
import { isBusinessWebsite } from "../research/business-host";
import { distanceKm } from "./discovery-geo";

export const businessWords = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const numberedStreet = (location: string) => {
  const address = businessWords(location.split(/[,#]/)[0])
    .replace(
      /\s+(?:\d+(?:st|nd|rd|th)\s+)?(?:fl|floor|suite|ste|unit|apt)\b.*$/,
      "",
    )
    .replace(/\bstreet\b/g, "st")
    .replace(/\bavenue\b/g, "ave")
    .replace(/\broad\b/g, "rd");
  return /^\d\S*\s+\S/.test(address) ? address : null;
};
const phones = (lead: Opportunity) =>
  (lead.contacts || [])
    .filter((c) => c.kind === "phone")
    .map((c) => c.value.replace(/\D/g, ""));

// Return a suggestion only. A name alone cannot distinguish branches, and a
// map pin alone cannot distinguish businesses in the same building.
export function matchWebsite(
  item: Opportunity,
  rows: Opportunity[],
): WebsiteSuggestion | null {
  const point = listingPoint(item);
  if (item.url || !point || !businessWords(item.name)) return null;
  const candidates = new Map<string, WebsiteSuggestion>();
  const address = numberedStreet(item.location),
    known = phones(item);
  for (const row of rows) {
    if (
      !row.url ||
      !row.coordinates ||
      row.id === item.id ||
      businessWords(row.name) !== businessWords(item.name)
    )
      continue;
    const url = new URL(row.url);
    if (!isBusinessWebsite(url)) continue;
    const other = numberedStreet(row.location);
    const distance = distanceKm(point, row.coordinates);
    if (
      address && other ? address !== other || distance > 0.15 : distance > 0.04
    )
      continue;
    const found = phones(row);
    candidates.set(url.href, {
      website: url.href,
      name: row.name,
      location: row.location,
      sourceUrl: row.sourceUrl,
      phoneConflict:
        known.length > 0 &&
        found.length > 0 &&
        !known.some((phone) => found.includes(phone)),
    });
  }
  return candidates.size === 1 ? [...candidates.values()][0] : null;
}

export function suggestWebsites(
  rows: Opportunity[],
  alsoChecked: Opportunity[],
) {
  const suggestions: Record<string, WebsiteSuggestion> = {};
  for (const item of rows) {
    const suggestion = matchWebsite(item, alsoChecked);
    if (suggestion) suggestions[item.id] = suggestion;
  }
  return suggestions;
}

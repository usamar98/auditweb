import { z } from "zod";
import { marketLanguage } from "../discovery/language";
import {
  directoryAuthorization,
  googleMapsLookupLimit,
} from "./discovery-config";
import { listingPoint, whatsappLink } from "../discovery/lead";
import type {
  DiscoveryQuery,
  LeadContact,
  Opportunity,
} from "../discovery/types";
import { validatePublicUrl } from "../intelligence/network";
import { isBusinessWebsite } from "../research/business-host";
import { phoneNumber, publicMailbox } from "../research/contacts-server";
import { mergeContacts } from "./discovery-evidence";
import { distanceKm, type CityCenter } from "./discovery-geo";
import { businessWords, numberedStreet } from "./discovery-website-match";

const endpoint = "https://api.dataforseo.com/v3/serp/google/maps/live/advanced";
const optionalText = z.string().trim().max(2048).nullish().catch(null);
const place = z.object({
  type: z.literal("maps_search"),
  title: z.string().trim().min(1).max(500),
  original_title: optionalText,
  place_id: z
    .string()
    .trim()
    .regex(/^[\w-]{3,256}$/)
    .nullish()
    .catch(null),
  cid: z
    .string()
    .regex(/^\d{1,25}$/)
    .nullish()
    .catch(null),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  address: optionalText,
  address_info: z
    .object({ address: optionalText, country_code: optionalText })
    .nullish(),
  url: optionalText,
  phone: optionalText,
  contact_url: optionalText,
  is_paid: z.boolean().nullish(),
  is_permanently_closed: z.boolean().nullish(),
});
type Place = z.infer<typeof place>;
const responseShape = z.object({
  status_code: z.number().optional(),
  tasks: z
    .array(
      z.object({
        status_code: z.number(),
        result: z
          .array(z.object({ items: z.array(z.unknown()).nullish() }))
          .nullish(),
      }),
    )
    .max(1)
    .nullish(),
});

function sourceLink(hit: Place) {
  if (hit.place_id)
    return (
      "https://www.google.com/maps/search/?" +
      new URLSearchParams({
        api: "1",
        query: hit.title,
        query_place_id: hit.place_id,
      })
    );
  return "https://maps.google.com/?cid=" + hit.cid;
}

function publicWebsite(raw?: string | null) {
  if (!raw) return null;
  try {
    const url = validatePublicUrl(raw.includes("://") ? raw : "https://" + raw);
    if (!isBusinessWebsite(url) || url.href.length > 2048) return null;
    return url;
  } catch {
    return null;
  }
}

const host = (url: URL) =>
  url.hostname.replace(/^www\./, "").replace(/\.$/, "");
function sameBusiness(item: Opportunity, hit: Place, country: string) {
  if ((!hit.place_id && !hit.cid) || hit.is_paid || hit.is_permanently_closed)
    return false;
  if (
    hit.address_info?.country_code &&
    hit.address_info.country_code.toUpperCase() !== country
  )
    return false;
  if (item.source === "dataforseo") {
    // Directory IDs are Google place IDs or CIDs. Never join two different
    // branches just because they share a trading name.
    const id = item.id.slice("dataforseo:".length);
    return id === hit.place_id || id === hit.cid;
  }
  const point = listingPoint(item);
  if (!point || hit.latitude == null || hit.longitude == null) return false;
  const name = businessWords(item.name);
  if (
    !name ||
    (name !== businessWords(hit.title) &&
      name !== businessWords(hit.original_title ?? ""))
  )
    return false;
  const distance = distanceKm(point, {
    latitude: hit.latitude,
    longitude: hit.longitude,
  });
  if (distance > 0.15) return false;
  const street = numberedStreet(item.location);
  const other = numberedStreet(hit.address_info?.address || hit.address || "");
  if (street && other) return street === other;
  if (distance > 0.04) return false;
  const website = publicWebsite(hit.url),
    original = publicWebsite(item.url);
  const phone = hit.phone && phoneNumber(hit.phone);
  return !!(
    (website && original && host(website) === host(original)) ||
    (phone &&
      item.contacts?.some((c) => c.kind === "phone" && c.value === phone))
  );
}

// Keep the original directory identity and never infer that an empty Maps
// field means a business lacks a website. Do not take the first search hit.
export function applyMapsMatch(
  item: Opportunity,
  items: unknown[],
  country: string,
  checkedAt: string,
): Opportunity {
  const matches: Place[] = [];
  for (const raw of items) {
    const parsed = place.safeParse(raw);
    if (parsed.success && sameBusiness(item, parsed.data, country))
      matches.push(parsed.data);
  }
  if (matches.length !== 1) return item;
  const hit = matches[0];
  const sourceUrl = sourceLink(hit);
  if (sourceUrl.length > 2048) return item;
  const website = publicWebsite(hit.url);
  const original = publicWebsite(item.url);
  if (website && original && host(website) !== host(original)) return item;
  const addedWebsite = !item.url && !!website;
  const contacts: LeadContact[] = [];
  function add(kind: LeadContact["kind"], value: string | undefined) {
    if (value && value.length <= 500)
      contacts.push({
        kind,
        value,
        source_url: sourceUrl,
        observed_at: checkedAt,
        verification: "Published on Google Maps via DataForSEO",
      });
  }
  if (hit.phone) add("phone", phoneNumber(hit.phone));
  for (const value of [hit.url, hit.contact_url]) {
    if (!value) continue;
    const wa = whatsappLink(value);
    if (wa) add("social", wa);
    else if (/^mailto:/i.test(value))
      add("email", publicMailbox(value.slice(7).split("?")[0]));
  }
  const contact = publicWebsite(hit.contact_url);
  const site = website || original;
  if (
    contact &&
    site &&
    host(contact) === host(site) &&
    contact.href !== site.href
  )
    add("contact_page", contact.href);
  const detail = website
    ? "Google Maps lists " + website.hostname + " for this business."
    : "A matching Google Maps listing was found. Its website field is empty or unusable.";
  const merged = mergeContacts([...(item.contacts ?? []), ...contacts]);
  return {
    ...item,
    ...(addedWebsite && website
      ? {
          url: website.href,
          websiteStatus: "website" as const,
          pitchAngle:
            "Review the website found on Google Maps before choosing a service.",
        }
      : {}),
    ...(merged.length ? { contacts: merged } : {}),
    googleMaps: { sourceUrl, checkedAt, addedWebsite },
    evidence: [
      { label: "Google Maps match", detail, url: sourceUrl, checkedAt },
      ...item.evidence,
    ].slice(0, 10),
  };
}

function queryFor(row: Opportunity, query: DiscoveryQuery, center: CityCenter) {
  const point = listingPoint(row) ?? center;
  // Keep the query literal. Provider search operators can change pricing.
  const locality = businessWords(row.location).includes(
    businessWords(query.city.split(",")[0]),
  )
    ? row.location
    : row.location + " " + query.city;
  const keyword = [row.name, locality, query.country]
    .join(" ")
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 690);
  return {
    keyword,
    location_coordinate: [
      point.latitude.toFixed(6),
      point.longitude.toFixed(6),
      "17z",
    ].join(","),
    language_code: marketLanguage(query.country, query.language),
    depth: 10,
    max_crawl_pages: 1,
  };
}

export async function checkGoogleMaps(
  rows: Opportunity[],
  query: DiscoveryQuery,
  center: CityCenter,
  licensed: boolean,
  request: typeof fetch = fetch,
) {
  const cap = licensed ? googleMapsLookupLimit() : 0;
  if (!cap || !rows.length) return { rows };
  const auth = directoryAuthorization();
  const quality = (item: Opportunity) =>
    Number(!!item.url) * 2 +
    Number(!!item.contacts?.some((c) => c.kind === "phone"));
  const queue = rows
    .map((item, i) => ({ item, i }))
    // A registry address without a pin cannot pass the branch-distance test.
    .filter(({ item }) => item.source === "dataforseo" || listingPoint(item))
    .sort((a, b) => quality(a.item) - quality(b.item))
    .slice(0, cap);
  const output = [...rows];
  const stats = { attempted: 0, matched: 0, failed: 0 };
  const deadline = AbortSignal.timeout(42000);
  let stopped = false;
  async function worker() {
    while (!stopped && !deadline.aborted) {
      const next = queue.shift();
      if (!next) return;
      const { item, i } = next;
      stats.attempted++;
      try {
        const result = await request(endpoint, {
          method: "POST",
          headers: { Authorization: auth, "Content-Type": "application/json" },
          body: JSON.stringify([queryFor(item, query, center)]),
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.any([deadline, AbortSignal.timeout(12500)]),
        });
        if (!result.ok) {
          if ([401, 402, 403, 429].includes(result.status)) stopped = true;
          stats.failed++;
          continue;
        }
        const response = responseShape.parse(await result.json());
        const task = response.tasks?.[0];
        if (
          (response.status_code != null && response.status_code !== 20000) ||
          task?.status_code !== 20000
        ) {
          if (
            [response.status_code, task?.status_code].some(
              (s) => s != null && s >= 40100 && s < 40400,
            )
          )
            stopped = true;
          stats.failed++;
          continue;
        }
        const items = task.result?.flatMap((r) => r.items ?? []) ?? [];
        const enriched = applyMapsMatch(
          item,
          items,
          query.country,
          new Date().toISOString(),
        );
        if (enriched !== item) {
          output[i] = enriched;
          stats.matched++;
        }
      } catch {
        // An optional Maps outage must not discard the underlying lead.
        stats.failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
  return { rows: output, stats };
}

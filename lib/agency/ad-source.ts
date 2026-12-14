import { createHash } from "node:crypto";
import {
  marketLanguage,
  searchPhrase,
  type SearchLanguage,
} from "../discovery/language";
import { z } from "zod";
import { validatePublicUrl } from "../intelligence/network";
import { HttpError } from "../server/http";
import { adSearchConfigured } from "../server/discovery-config";
import { directAdLandingUrl } from "./ad-landing";
import { requestAdData } from "./ad-dataforseo";
import type { AdLocation } from "./ad-location";
import type { SearchAdPlatform, SponsoredAd } from "./ad-search-types";

export type AdSearchInput = {
  niche: string;
  language?: SearchLanguage;
  city: string;
  country: string;
  locationKind?: AdLocation["kind"] | "auto";
};
export type { SponsoredAd } from "./ad-search-types";

export { adSearchConfigured };

const unavailable = () =>
  new HttpError(
    503,
    "The sponsored search provider could not complete this search. Try again later.",
  );
const providerReply = z.object({
  status_code: z.number(),
  tasks: z
    .array(z.object({ status_code: z.number(), result: z.unknown() }))
    .length(1),
});
const searchPage = z.object({
  check_url: z.string(),
  datetime: z.string(),
  items: z.array(z.unknown()).nullable(),
});
const resultItem = z.object({
  type: z.enum(["paid", "organic"]),
  domain: z.string().min(1).max(253),
  title: z.string().trim().min(1),
  description: z.string().nullish(),
  website_name: z.string().nullish(),
  breadcrumb: z.string().nullish(),
  url: z.string().nullish(),
  checks: z.array(z.string()).nullish(),
});
function publicUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = validatePublicUrl(value);
    return url.href.length <= 2048 ? url : null;
  } catch {
    return null;
  }
}
function advertiserDomain(value: string) {
  if (/[/@?#:%\\\s]/.test(value)) return null;
  const address = directAdLandingUrl("https://" + value);
  return address ? new URL(address).hostname.replace(/^www\./, "") : null;
}

function publisherSource(platform: SearchAdPlatform, value: string) {
  const url = publicUrl(value);
  if (!url || url.protocol !== "https:" || url.pathname !== "/search")
    return null;
  const host = url.hostname;
  if (platform === "yahoo") {
    return /^(?:[a-z]{2}(?:-[a-z]{2})?\.)?search\.yahoo\.(?:com|co\.jp)$/.test(
      host,
    ) && url.searchParams.get("p")
      ? url
      : null;
  }
  const matches =
    platform === "google"
      ? ["www.google.com", "google.com"].includes(host)
      : /^(?:www\.|[a-z]{2}\.)?bing\.com$/.test(host);
  return matches && url.searchParams.get("q") ? url : null;
}

function adClick(platform: SearchAdPlatform, url: URL | null) {
  if (!url || url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^www\./, "");
  if (platform === "google") {
    return ["google.com", "googleadservices.com"].includes(host) &&
      ["/aclk", "/pagead/aclk"].includes(url.pathname)
      ? url
      : null;
  }
  // Microsoft serves sponsored clicks on Bing and Yahoo Search.
  return host === "bing.com" && url.pathname === "/aclick" ? url : null;
}

function clickDestination(platform: SearchAdPlatform, click: URL) {
  const values = click.searchParams.getAll(
    platform === "google" ? "adurl" : "u",
  );
  if (values.length !== 1) return null;
  const value = values[0];
  if (/^https?:\/\//i.test(value)) return value;
  if (platform === "google" || !/^[\w-]+={0,2}$/.test(value)) return null;
  try {
    // Some Microsoft clicks carry a base64url-encoded destination. Never fetch the click.
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    return /^https?%3a%2f%2f/i.test(decoded)
      ? decodeURIComponent(decoded)
      : decoded;
  } catch {
    return null;
  }
}

function displayDomain(breadcrumb: string | null | undefined) {
  const token = breadcrumb?.trim().split(/[\s›»]/, 1)[0];
  if (!token) return null;
  const host = token.replace(/^https?:\/\//i, "").split("/", 1)[0];
  return advertiserDomain(host);
}

function matchedLanding(value: string | null | undefined, domain: string) {
  const destination = value ? directAdLandingUrl(value) : null;
  if (!destination) return null;
  const host = new URL(destination).hostname.replace(/^www\./, "");
  return host === domain || host.endsWith("." + domain) ? destination : null;
}
const cleanText = (value: string, max: number) =>
  value.replace(/\s+/g, " ").trim().slice(0, max);

/** Organic domains can seed archive lookups, but only paid placements enter the search evidence. */
export function parseAdEngine(
  platform: SearchAdPlatform,
  payload: unknown,
  now = Date.now(),
) {
  const envelope = providerReply.safeParse(payload);
  if (!envelope.success || envelope.data.status_code !== 20000)
    throw unavailable();
  const task = envelope.data.tasks[0];
  if (task.status_code === 40102) return { ads: [], candidateDomains: [] };
  if (task.status_code !== 20000) throw unavailable();
  const pages = z.array(searchPage).length(1).safeParse(task.result);
  if (!pages.success) throw unavailable();
  const page = pages.data[0];
  const search = publisherSource(platform, page.check_url);
  if (!search) throw unavailable();
  const timestamp = Date.parse(
    page.datetime.replace(
      /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d:\d\d)$/,
      "$1T$2$3",
    ),
  );
  if (
    !Number.isFinite(timestamp) ||
    timestamp < now - 86_400_000 ||
    timestamp > now + 300_000
  )
    throw unavailable();
  const observedAt = new Date(timestamp).toISOString();
  const businesses = new Map<string, SponsoredAd>();
  const candidateDomains = new Set<string>();
  for (const raw of page.items ?? []) {
    const parsed = resultItem.safeParse(raw);
    if (!parsed.success || parsed.data.checks?.includes("is_malicious"))
      continue;
    const item = parsed.data;
    const supplied = publicUrl(item.url);
    const declared = advertiserDomain(item.domain);
    if (item.type === "organic") {
      if (
        declared &&
        matchedLanding(supplied?.href, declared) &&
        !/(^|\.)(?:yelp|angi|homeadvisor|thumbtack|tripadvisor|wikipedia|bbb|yellowpages)\.(?:com|org)$/.test(
          declared,
        )
      )
        candidateDomains.add(declared);
      continue;
    }
    const click = adClick(platform, supplied);
    // Yahoo can report the Microsoft click host as "domain" and the advertiser in "breadcrumb".
    const domain = declared ?? (click && displayDomain(item.breadcrumb));
    if (!domain) continue;
    const landingUrl = matchedLanding(
      click ? clickDestination(platform, click) : supplied?.href,
      domain,
    );
    const headline = cleanText(item.title, 300);
    const identity = [
      domain,
      headline,
      item.description ?? "",
      landingUrl ?? "",
    ];
    // Keep existing signed and saved Google observations stable across the upgrade.
    if (platform !== "google") identity.unshift(platform);
    const ad: SponsoredAd = {
      id: createHash("sha256").update(identity.join("\n")).digest("hex"),
      business: cleanText(item.website_name || "", 160) || domain,
      domain,
      platform,
      headline,
      copy: cleanText(
        [headline, item.description].filter(Boolean).join(" "),
        1500,
      ),
      adUrl: click?.href ?? landingUrl,
      adUrlKind: click ? "sponsored" : landingUrl ? "destination" : null,
      landingUrl,
      sourceUrl: search.href,
      observedAt,
    };
    const prior = businesses.get(domain);
    if (
      !prior ||
      (!prior.adUrl && ad.adUrl) ||
      (!prior.landingUrl && landingUrl)
    )
      businesses.set(domain, ad);
  }
  return {
    ads: [...businesses.values()].slice(0, 8),
    candidateDomains: [...candidateDomains],
  };
}

function engineLocation(platform: SearchAdPlatform, location: AdLocation) {
  if (location.kind === "state")
    return { location_name: location.locationName };
  // Google and Yahoo require a third radius value; Bing accepts only latitude and longitude.
  const coordinates = [
    location.latitude.toFixed(6),
    location.longitude.toFixed(6),
  ];
  if (platform !== "bing") coordinates.push("200");
  return { location_coordinate: coordinates.join(",") };
}

export async function searchAdEngine(
  platform: SearchAdPlatform,
  input: AdSearchInput,
  location: AdLocation,
  request: typeof fetch = fetch,
) {
  if (!adSearchConfigured())
    throw new HttpError(
      503,
      "Live advertiser search requires a configured DataForSEO SERP account.",
    );
  const searchName =
    location.kind === "state" ? location.stateName : location.cityName;
  const task = {
    keyword:
      searchPhrase(input.niche, input.country, input.language) +
      " " +
      searchName,
    ...engineLocation(platform, location),
    ...(platform === "google" ? { se_domain: "google.com" } : {}),
    language_code: marketLanguage(input.country, input.language),
    device: "desktop",
    depth: 10,
  };
  const payload = await requestAdData(
    `${platform}/organic/live/advanced`,
    task,
    request,
  );
  return parseAdEngine(platform, payload);
}

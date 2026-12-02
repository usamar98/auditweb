import { createHash } from "node:crypto";
import { z } from "zod";
import { validatePublicUrl } from "../intelligence/network";
import { resolveCity } from "../server/discovery-open-map";
import { HttpError } from "../server/http";
import { directAdLandingUrl } from "./ad-landing";

export type AdSearchInput = { niche: string; city: string; country: string };
export type AdCity = Awaited<ReturnType<typeof resolveCity>>;
export type SponsoredAd = {
  id: string;
  business: string;
  domain: string;
  headline: string;
  copy: string;
  adUrl: string | null;
  adUrlKind: "creative" | "sponsored" | "destination" | null;
  landingUrl: string | null;
  sourceUrl: string;
  observedAt: string;
};

export const adSearchConfigured = () =>
  Boolean(
    process.env.DATAFORSEO_ADS_ENABLED === "true" &&
    process.env.DATAFORSEO_LOGIN?.trim() &&
    process.env.DATAFORSEO_PASSWORD?.trim(),
  );

export function resolveAdCity(city: string, country: string) {
  return resolveCity(
    { city: city.trim(), country: country.trim().toUpperCase() },
    { requireUnique: true },
  );
}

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
const sponsoredItem = z.object({
  type: z.literal("paid"),
  domain: z.string().min(1).max(253),
  title: z.string().trim().min(1),
  description: z.string().nullish(),
  website_name: z.string().nullish(),
  url: z.string().nullish(),
  checks: z.array(z.string()).nullish(),
});
function publicUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    return validatePublicUrl(value);
  } catch {
    return null;
  }
}
function advertiserDomain(value: string) {
  if (/[/@?#:%\\\s]/.test(value)) return null;
  return publicUrl("https://" + value)?.hostname.replace(/^www\./, "") ?? null;
}
function googleAdClick(url: URL) {
  return (
    url.protocol === "https:" &&
    [
      "www.google.com",
      "google.com",
      "www.googleadservices.com",
      "googleadservices.com",
    ].includes(url.hostname) &&
    ["/aclk", "/pagead/aclk"].includes(url.pathname)
  );
}
const cleanText = (value: string, max: number) =>
  value.replace(/\s+/g, " ").trim().slice(0, max);

/** Accept only an actual paid placement with a dated, provider-supplied search source. */
export function parseSponsoredAds(
  payload: unknown,
  now = Date.now(),
): SponsoredAd[] {
  const envelope = providerReply.safeParse(payload);
  if (!envelope.success || envelope.data.status_code !== 20000)
    throw unavailable();
  const task = envelope.data.tasks[0];
  if (task.status_code === 40102) return [];
  if (task.status_code !== 20000) throw unavailable();
  const pages = z.array(searchPage).length(1).safeParse(task.result);
  if (!pages.success) throw unavailable();
  const page = pages.data[0];
  const search = publicUrl(page.check_url);
  if (
    !search ||
    search.protocol !== "https:" ||
    !["www.google.com", "google.com"].includes(search.hostname) ||
    search.pathname !== "/search" ||
    !search.searchParams.has("q")
  )
    throw unavailable();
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
  for (const raw of page.items ?? []) {
    const parsed = sponsoredItem.safeParse(raw);
    if (!parsed.success || parsed.data.checks?.includes("is_malicious"))
      continue;
    const item = parsed.data;
    const domain = advertiserDomain(item.domain);
    if (!domain) continue;
    const supplied = publicUrl(item.url);
    const isClick = supplied && googleAdClick(supplied);
    const clickLink = isClick ? supplied.href : null;
    // Read the explicitly supplied advertiser destination without visiting an ad click endpoint.
    let destination = supplied?.href;
    if (isClick) {
      const targets = supplied.searchParams.getAll("adurl");
      destination = targets.length === 1 ? targets[0] : undefined;
    }
    const candidate = destination ? directAdLandingUrl(destination) : null;
    const host = candidate && new URL(candidate).hostname.replace(/^www\./, "");
    const landingUrl =
      host && (host === domain || host.endsWith("." + domain))
        ? candidate
        : null;
    const headline = cleanText(item.title, 300);
    const ad: SponsoredAd = {
      id: createHash("sha256")
        .update(
          [domain, headline, item.description ?? "", landingUrl ?? ""].join(
            "\n",
          ),
        )
        .digest("hex"),
      business: cleanText(item.website_name || "", 160) || domain,
      domain,
      headline,
      copy: cleanText(
        [headline, item.description].filter(Boolean).join(" "),
        1500,
      ),
      adUrl: clickLink ?? landingUrl,
      adUrlKind: clickLink ? "sponsored" : landingUrl ? "destination" : null,
      landingUrl,
      sourceUrl: search.href,
      observedAt,
    };
    const prior = businesses.get(domain);
    if (!prior || (!prior.landingUrl && landingUrl)) businesses.set(domain, ad);
  }
  return [...businesses.values()].slice(0, 8);
}

export async function searchSponsoredAds(
  input: AdSearchInput,
  center: AdCity,
  request: typeof fetch = fetch,
): Promise<SponsoredAd[]> {
  if (!adSearchConfigured())
    throw new HttpError(
      503,
      "Live advertiser search requires a configured DataForSEO SERP account.",
    );
  // One ten-result SERP, geolocated to the city's coordinates. DataForSEO specifies radius in millimetres.
  const task = {
    keyword: input.niche.trim() + " " + input.city.split(",")[0].trim(),
    location_coordinate: [
      center.latitude.toFixed(6),
      center.longitude.toFixed(6),
      200,
    ].join(","),
    se_domain: "google.com",
    language_code: "en",
    device: "desktop",
    depth: 10,
  };
  const credentials =
    process.env.DATAFORSEO_LOGIN + ":" + process.env.DATAFORSEO_PASSWORD;
  try {
    const response = await request(
      "https://api.dataforseo.com/v3/serp/google/organic/live/advanced",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Basic " + Buffer.from(credentials).toString("base64"),
        },
        body: JSON.stringify([task]),
        signal: AbortSignal.timeout(26_000),
        cache: "no-store",
        redirect: "error",
      },
    );
    if (!response.ok) throw unavailable();
    return parseSponsoredAds(await response.json());
  } catch {
    throw unavailable();
  }
}

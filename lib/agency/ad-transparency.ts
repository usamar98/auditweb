import { createHash } from "node:crypto";
import { z } from "zod";
import { validatePublicUrl } from "../intelligence/network";
import { HttpError } from "../server/http";
import { requestAdData } from "./ad-dataforseo";
import type { AdLocation } from "./ad-location";
import type { SponsoredAd } from "./ad-search-types";

const day = 86_400_000;
const archiveWindow = 30 * day;
const clockSkew = 5 * 60_000;
const coordinates = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const envelope = z.object({
  status_code: z.number(),
  tasks: z.tuple([
    z.object({
      status_code: z.number(),
      data: z.object({ target: z.string().optional() }).optional(),
      result: z.unknown(),
    }),
  ]),
});
const results = z.tuple([
  z.object({ datetime: z.string(), items: z.array(z.unknown()).nullable() }),
]);
const creative = z.object({
  type: z.literal("ads_search"),
  advertiser_id: z.string().regex(/^AR\d+$/),
  creative_id: z.string().regex(/^CR\d+$/),
  title: z.string().trim().min(1),
  url: z.string().max(2048),
  first_shown: z.string().nullish(),
  last_shown: z.string(),
});

function archiveDate(value: string) {
  const normalized = value.replace(
    /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d:\d\d)$/,
    "$1T$2$3",
  );
  if (!z.iso.datetime({ offset: true }).safeParse(normalized).success)
    return NaN;
  return Date.parse(normalized);
}

function creativeLink(item: z.infer<typeof creative>, country: string) {
  try {
    const url = validatePublicUrl(item.url);
    if (
      url.origin !== "https://adstransparency.google.com" ||
      url.pathname !==
        `/advertiser/${item.advertiser_id}/creative/${item.creative_id}`
    )
      return null;
    const regions = url.searchParams.getAll("region");
    if (
      regions.length &&
      (regions.length !== 1 || regions[0].toUpperCase() !== country)
    )
      return null;
    return url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}

/** The archive's title is the advertiser name. The creative has no ad copy or destination in this feed. */
export async function searchAdTransparency(
  domain: string,
  country: string,
  location: AdLocation,
  request: typeof fetch = fetch,
): Promise<SponsoredAd[]> {
  const now = Date.now();
  const cutoff = now - archiveWindow;
  const target = validatePublicUrl("https://" + domain).hostname;
  if (
    target !== domain ||
    !/^[A-Z]{2}$/.test(country) ||
    (location.kind === "city"
      ? !coordinates.safeParse(location).success
      : !location.countryName.trim() || location.country !== country)
  )
    throw new HttpError(422, "Choose a valid advertiser domain and location.");
  const payload = await requestAdData(
    "google/ads_search/live/advanced",
    {
      target,
      ...(location.kind === "state"
        ? { location_name: location.countryName }
        : {
            location_coordinate: `${location.latitude.toFixed(6)},${location.longitude.toFixed(6)}`,
          }),
      date_from: new Date(cutoff).toISOString().slice(0, 10),
      date_to: new Date(now).toISOString().slice(0, 10),
      depth: 40,
    },
    request,
  );
  const unavailable = () =>
    new HttpError(
      503,
      "Google Ads Transparency Center could not complete the advertiser lookup.",
    );
  const parsed = envelope.safeParse(payload);
  if (!parsed.success || parsed.data.status_code !== 20000) throw unavailable();
  const task = parsed.data.tasks[0];
  if (task.status_code === 40102) return [];
  if (
    task.status_code !== 20000 ||
    (task.data?.target && task.data.target !== target)
  )
    throw unavailable();
  const parsedPage = results.safeParse(task.result);
  if (!parsedPage.success) throw unavailable();
  const [page] = parsedPage.data;
  const observed = archiveDate(page.datetime);
  if (
    !Number.isFinite(observed) ||
    observed < now - day ||
    observed > now + clockSkew
  )
    throw unavailable();

  let newest: SponsoredAd | undefined;
  let mostRecent = -Infinity;
  for (const raw of page.items ?? []) {
    const item = creative.safeParse(raw);
    if (!item.success) continue;
    const row = item.data;
    const last = archiveDate(row.last_shown);
    if (
      !Number.isFinite(last) ||
      last < cutoff ||
      last > Math.min(observed, now) + clockSkew ||
      last <= mostRecent
    )
      continue;
    if (row.first_shown) {
      const first = archiveDate(row.first_shown);
      if (!Number.isFinite(first) || first > last) continue;
    }
    const link = creativeLink(row, country);
    if (!link) continue;
    newest = {
      id: createHash("sha256")
        .update(
          ["transparency", target, row.advertiser_id, row.creative_id].join(
            "\n",
          ),
        )
        .digest("hex"),
      platform: "transparency",
      business: row.title.replace(/\s+/g, " ").slice(0, 160),
      domain: target,
      headline: "",
      copy: "",
      adUrl: link,
      adUrlKind: "creative",
      sourceUrl: link,
      landingUrl: null,
      lastShown: new Date(last).toISOString(),
      observedAt: new Date(observed).toISOString(),
    };
    mostRecent = last;
  }
  return newest ? [newest] : [];
}

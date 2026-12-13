import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { Compression, FetchSource, PMTiles, type Source } from "pmtiles";
import { gunzipSync } from "node:zlib";
import type { DiscoveryQuery, Opportunity } from "../discovery/types";
import { listingOpportunity } from "./discovery-evidence";
import { lookupCategory, type DiscoveryCity } from "./discovery-open-map";
import { HttpError } from "./http";
import { DISCOVERY_RESULT_LIMIT } from "../discovery/limits";
import {
  collectBusinesses,
  distanceKm,
  matchesCity,
  pointAtDistance,
  type Coordinates,
} from "./discovery-geo";

type Properties = Record<string, string | number | boolean>;
const toSlug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
const categories: Record<string, string[]> = {
  clothing_store:["clothing_store","clothing","clothing_shop"],
  roofing_contractor: ["roofing", "roofer"],
  hvac_contractor: [
    "heating_and_air_conditioning",
    "heating_ventilating_and_air_conditioning",
    "hvac",
    "heating_and_cooling",
  ],
  plumber: ["plumbing"],
  landscaper: ["landscaping", "gardener", "landscape_architect"],
  construction_company: [
    "contractor",
    "building_contractor",
    "construction_services",
    "construction_company",
    "general_contractor",
  ],
  house_cleaning_service: [
    "home_cleaning",
    "house_cleaning",
    "cleaning_service",
  ],
  dentist: ["dentistry", "dentist", "dental_clinic"],
  hair_salon: ["hair_salon", "beauty_salon", "hairdresser"],
  auto_repair_shop: ["automotive_repair", "auto_repair", "auto_repair_shop"],
  gym: ["gym", "gyms", "fitness_center", "fitness_centre"],
  cafe: ["cafe", "coffee_shop", "coffeehouse"],
  lawyer: ["lawyer", "lawyers", "legal_services", "law_office"],
};
function json<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) ?? fallback;
  } catch {
    return fallback;
  }
}
const values = (field: unknown) => {
  const data = json<unknown>(field, []);
  return Array.isArray(data)
    ? data.filter((s): s is string => typeof s === "string")
    : [];
};

export function matchesOverture(p: Properties, keywords: Set<string>) {
  const taxonomy = json<{ primary?: string; hierarchy?: string[] }>(
    p.taxonomy,
    {},
  );
  const old = json<{ primary?: string }>(p.categories, {});
  const tags = [
    taxonomy.primary,
    old.primary,
    p.basic_category,
    ...(Array.isArray(taxonomy.hierarchy) ? taxonomy.hierarchy : []),
  ];
  return tags.some(
    (tag) =>
      typeof tag === "string" &&
      [...keywords].some((key) => tag === key || tag.endsWith("_" + key)),
  );
}

export function overtureListing(
  p: Properties,
  input: DiscoveryQuery,
  city: DiscoveryCity,
  checkedAt: string,
  longitude: number,
  latitude: number,
  release: string,
) {
  const distance = distanceKm(city, { longitude, latitude });
  if (
    !Number.isFinite(distance) ||
    (input.radiusKm !== null && distance > input.radiusKm)
  )
    return null;
  const name = p["@name"] || json<{ primary?: string }>(p.names, {}).primary;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof p.id !== "string" ||
    !/^[a-zA-Z0-9-]{8,80}$/.test(p.id)
  )
    return null;
  if (
    p.operating_status &&
    !["open", "operating"].includes(String(p.operating_status))
  )
    return null;
  if (typeof p.confidence !== "number" || p.confidence < 0.7) return null;
  const [address] = json<
    {
      freeform?: string;
      locality?: string;
      region?: string;
      country?: string;
    }[]
  >(p.addresses, []);
  if (address?.country && address.country.toUpperCase() !== input.country)
    return null;
  if (
    input.radiusKm === null &&
    (!address?.country ||
      !matchesCity(input, city, address.locality, { longitude, latitude }))
  )
    return null;
  const sourceUrl = `https://explore.overturemaps.org/?layers=place&feature=places.place.${p.id}#17/${latitude.toFixed(5)}/${longitude.toFixed(5)}`;
  const category =
    json<{ primary?: string }>(p.taxonomy, {}).primary ||
    json<{ primary?: string }>(p.categories, {}).primary ||
    String(p.basic_category || input.industry);
  const row = listingOpportunity({
    id: "overture:" + p.id,
    name: name.trim().slice(0, 300),
    source: "overture",
    sourceUrl,
    checkedAt,
    links: values(p.websites),
    socialLinks: values(p.socials),
    phones: values(p.phones),
    emails: values(p.emails),
    coordinates: { latitude, longitude },
    industry: category.replaceAll("_", " ").slice(0, 300),
    location: (
      [address?.freeform, address?.locality, address?.region]
        .filter(Boolean)
        .join(", ") || "Near " + city.label
    ).slice(0, 600),
  });
  if (row) {
    row.distanceKm = distance;
    row.evidence.push({
      label: "Directory record",
      detail: `Overture’s ${release.slice(0, 10)} Places release lists ${row.name} under ${row.industry}.`,
      url: sourceUrl,
      checkedAt,
    });
  }
  return row;
}

const zoom = 14,
  n = 2 ** zoom;
function tileAt({ longitude, latitude }: Coordinates) {
  const lat =
    (Math.min(85.0511287, Math.max(-85.0511287, latitude)) * Math.PI) / 180;
  return [
    (Math.floor(((longitude + 180) / 360) * n) + n) % n,
    Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n),
  ] as const;
}

export function discoveryTiles(center: Coordinates, radiusKm: number | null) {
  const [cx, cy] = tileAt(center);
  const unique = new Map<string, readonly [number, number]>();
  function add(x: number, y: number) {
    if (y < 0 || y >= n) return;
    const tx = (x + n) % n;
    unique.set(tx + "/" + y, [tx, y]);
  }
  // The first batch includes both central and outlying neighbourhoods even
  // when densely populated central tiles could fill the entire result set.
  add(cx, cy);
  if (radiusKm === null) {
    // Sample progressively wider neighbourhoods within the same tile budget.
    // The listing's city and country determine eligibility, not its distance.
    for (const step of [1, 2, 4, 8, 16, 32, 64]) {
      for (const dx of [-step, 0, step])
        for (const dy of [-step, 0, step])
          if (dx || dy) add(cx + dx, cy + dy);
    }
    return [...unique.values()];
  }
  for (const bearing of [60, 240]) {
    const [x, y] = tileAt(pointAtDistance(center, radiusKm * 0.7, bearing));
    add(x, y);
  }
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
  ])
    add(cx + dx, cy + dy);
  for (const [fraction, offset] of [
    [0.3, 0],
    [0.6, 15],
    [0.9, 0],
    [1, 15],
  ]) {
    for (let angle = 0; angle < 360; angle += 30) {
      const [x, y] = tileAt(
        pointAtDistance(center, radiusKm * fraction, angle + offset),
      );
      add(x, y);
    }
  }
  return [...unique.values()];
}
export async function searchOverture(
  input: DiscoveryQuery,
  city: DiscoveryCity,
  checkedAt: string,
) {
  const signal = AbortSignal.timeout(18000);
  const catalog = await fetch("https://stac.overturemaps.org/catalog.json", {
    signal,
    next: { revalidate: 86400 },
  });
  if (!catalog.ok)
    throw new HttpError(503, "The public places catalogue is unavailable.");
  const release = (await catalog.json()).latest;
  if (typeof release !== "string" || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release))
    throw new HttpError(503, "The public places catalogue is unavailable.");
  const remote = new FetchSource(
    `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${release}/places.pmtiles`,
  );
  let remaining = 24 * 1024 * 1024;
  const source: Source = {
    getKey: () => remote.getKey(),
    getBytes: (offset, length, _signal, etag) => {
      if (length > remaining)
        throw new Error("Market download budget reached.");
      remaining -= length;
      return remote.getBytes(offset, length, signal, etag);
    },
  };
  const archive = new PMTiles(source, undefined, async (data, compression) => {
    if (compression === Compression.None) return data;
    if (compression !== Compression.Gzip)
      throw new Error("Unsupported places archive.");
    const out = gunzipSync(new Uint8Array(data), {
      maxOutputLength: 32 * 1024 * 1024,
    });
    return out.buffer.slice(
      out.byteOffset,
      out.byteOffset + out.byteLength,
    ) as ArrayBuffer;
  });
  const category = lookupCategory(input.industry).directory;
  const keywords = new Set([
    toSlug(input.industry),
    category,
    ...(categories[category] || []),
  ]);
  let rows: Opportunity[] = [];
  let complete = 0;
  async function scan([tx, ty]: readonly [number, number]) {
    const tile = await archive.getZxy(zoom, tx, ty, signal);
    complete++;
    const candidates: Opportunity[] = [];
    if (!tile) return candidates;
    const layer = new VectorTile(new PbfReader(tile.data)).layers.place;
    for (
      let i = 0;
      layer &&
      i < layer.length &&
      candidates.length < DISCOVERY_RESULT_LIMIT * 2;
      i++
    ) {
      const feature = layer.feature(i);
      if (!matchesOverture(feature.properties, keywords)) continue;
      const point = feature.toGeoJSON(tx, ty, zoom).geometry;
      if (point.type !== "Point") continue;
      const [lon, latitude] = point.coordinates;
      const row = overtureListing(
        feature.properties,
        input,
        city,
        checkedAt,
        lon,
        latitude,
        release,
      );
      if (row) candidates.push(row);
    }
    return candidates;
  }
  const tiles = discoveryTiles(city, input.radiusKm);
  // Interleave nearby neighbourhoods in planned order, independent of how
  // quickly each tile responds.
  for (
    let i = 0;
    i < tiles.length &&
    !signal.aborted &&
    remaining > 0 &&
    rows.length < DISCOVERY_RESULT_LIMIT;
    i += 3
  ) {
    const batch = await Promise.allSettled(tiles.slice(i, i + 3).map(scan));
    const candidates = batch.flatMap((tile) =>
      tile.status === "fulfilled" ? [tile.value] : [],
    );
    const depth = Math.max(0, ...candidates.map((tile) => tile.length));
    for (let j = 0; j < depth; j++)
      for (const tile of candidates) if (tile[j]) rows.push(tile[j]);
    rows = collectBusinesses(rows, DISCOVERY_RESULT_LIMIT);
  }
  if (!complete || (!rows.length && complete < tiles.length))
    throw new HttpError(
      503,
      "The public places directory did not finish this search.",
    );
  return rows;
}

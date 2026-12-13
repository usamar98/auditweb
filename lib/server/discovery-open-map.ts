import { z } from "zod";
import type { DiscoveryQuery, Opportunity } from "../discovery/types";
import { HttpError } from "./http";
import { listingOpportunity } from "./discovery-evidence";
import { collectBusinesses, distanceKm, listingCityName, type CityCenter } from "./discovery-geo";
import { cityLocalName } from "./discovery-city-options";
import { DISCOVERY_RESULT_LIMIT } from "../discovery/limits";

type Category = {
  aliases: string[];
  directory: string;
  tags: [string, string][];
};
const categories: Category[] = [
  {aliases:["clothing stores","clothing store","clothes shops"],directory:"clothing_store",tags:[["shop","clothes"]]},
  {
    aliases: ["roofers", "roofing", "roofer"],
    directory: "roofing_contractor",
    tags: [["craft", "roofer"]],
  },
  {
    aliases: ["hvac", "heating and air conditioning", "hvac contractors"],
    directory: "hvac_contractor",
    tags: [
      ["craft", "hvac"],
      ["craft", "heating_engineer"],
    ],
  },
  {
    aliases: ["plumbing", "plumber", "plumbers"],
    directory: "plumber",
    tags: [["craft", "plumber"]],
  },
  {
    aliases: ["landscaping", "landscapers", "landscaper", "gardening"],
    directory: "landscaper",
    tags: [
      ["craft", "gardener"],
      ["craft", "landscaper"],
    ],
  },
  {
    aliases: ["construction", "builders", "general contractors"],
    directory: "construction_company",
    tags: [
      ["craft", "builder"],
      ["office", "construction_company"],
    ],
  },
  {
    aliases: ["cleaning", "cleaners", "house cleaning"],
    directory: "house_cleaning_service",
    tags: [
      ["craft", "cleaning"],
      ["office", "cleaning"],
    ],
  },
  {
    aliases: ["electricians", "electrician", "electrical"],
    directory: "electrician",
    tags: [["craft", "electrician"]],
  },
  {
    aliases: ["dentists", "dentistry", "dentist", "dental"],
    directory: "dentist",
    tags: [
      ["amenity", "dentist"],
      ["healthcare", "dentist"],
    ],
  },
  {
    aliases: [
      "salons",
      "salon",
      "beauty salons",
      "hair salons",
      "hairdressers",
    ],
    directory: "hair_salon",
    tags: [
      ["shop", "hairdresser"],
      ["shop", "beauty"],
    ],
  },
  {
    aliases: ["restaurants", "restaurant"],
    directory: "restaurant",
    tags: [["amenity", "restaurant"]],
  },
  {
    aliases: ["cafes", "cafe", "coffee shops"],
    directory: "cafe",
    tags: [["amenity", "cafe"]],
  },
  {
    aliases: ["mechanics", "auto repair", "car repair"],
    directory: "auto_repair_shop",
    tags: [["shop", "car_repair"]],
  },
  {
    aliases: ["lawyers", "law firms", "attorneys"],
    directory: "lawyer",
    tags: [["office", "lawyer"]],
  },
  {
    aliases: ["gyms", "gym", "fitness"],
    directory: "gym",
    tags: [["leisure", "fitness_centre"]],
  },
  {
    aliases: ["bakeries", "bakery"],
    directory: "bakery",
    tags: [["shop", "bakery"]],
  },
];

const fold = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
export function lookupCategory(value: string) {
  const niche = fold(value);
  const known = categories.find(
    (c) =>
      c.aliases.includes(niche) || c.directory === niche.replace(/\s+/g, "_"),
  );
  if (known) return known;
  const slug = niche.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!slug)
    throw new HttpError(
      400,
      "Enter a niche such as restaurants, roofing or dentistry.",
    );
  return {
    directory: slug,
    tags: ["amenity", "craft", "shop", "office", "healthcare", "leisure"].map(
      (key) => [key, slug] as [string, string],
    ),
  };
}

export type DiscoveryCity = CityCenter & { label: string };

export class CityNotFound extends HttpError {
  constructor() {
    super(422, "City not found in this country. Use a city name, or a US city followed by its two-letter state.");
  }
}

export async function resolveCity(
  input: Pick<DiscoveryQuery, "city" | "country"> & Partial<DiscoveryQuery>,
  options: { requireUnique?: boolean } = {},
) {
  const term = fold(input.city);
  const lastComma = term.lastIndexOf(",");
  const requested = lastComma < 0 ? term : term.slice(0, lastComma).trim();
  const region = lastComma < 0 ? "" : term.slice(lastComma + 1).trim();
  const aliases: Record<string, string> = {
    "new york": "new york city",
    nyc: "new york city",
  };
  const city =
    input.country === "US" && Object.hasOwn(aliases, requested)
      ? aliases[requested]
      : requested;
  const { default: cities } = await import("all-the-cities");
  const candidates = cities.filter(
    (c) =>
      c.country === input.country &&
      (fold(cityLocalName(c)) === city ||
        (lastComma >= 0 && fold(c.name) === term)),
  );
  const matches = candidates.filter(
    (c) => !region || fold(c.adminCode) === region || fold(c.name) === term,
  );
  if (!matches.length && options.requireUnique && requested.includes(","))
    throw new HttpError(
      422,
      "Enter the city and region, and choose the country separately.",
    );
  if (options.requireUnique && matches.length > 1) {
    const alternatives = [
      ...new Set(
        matches.map((m) => [m.name, m.adminCode].filter(Boolean).join(", ")),
      ),
    ];
    throw new HttpError(
      422,
      alternatives.length > 1
        ? "Several cities match. Enter the city with its region, for example " +
            alternatives.slice(0, 6).join(" or ") +
            "."
        : "Several places match even within this region. Choose a nearby city with a unique name.",
    );
  }
  const best = matches.sort((a, b) => b.population - a.population)[0];
  if (!best) throw new CityNotFound();
  const [longitude, latitude] = best.loc.coordinates;
  const cityName = cityLocalName(best);
  const label = [
    cityName,
    (input.country === "US" ||
      (options.requireUnique && region && fold(best.adminCode) === region)) &&
      best.adminCode,
    best.country,
  ]
    .filter(Boolean)
    .join(", ");
  const center = { longitude, latitude, label, cityName };
  if (input.radiusKm !== null) return center;
  const namesakes = candidates
    .filter((c) => c !== best)
    .map(
      ({
        loc: {
          coordinates: [longitude, latitude],
        },
      }) => ({ longitude, latitude }),
    );
  return { ...center, namesakes };
}

const elementSchema = z.object({
  type: z.enum(["node", "way", "relation"]),
  id: z.number().int().positive(),
  tags: z.record(z.string(), z.string()),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  center: z
    .object({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
    })
    .optional(),
});
const mapReply = z.object({
  elements: z.array(z.unknown()),
  remark: z.string().optional(),
});
const appAgent = "SiteToPitch/1.0 (+https://sitetopitch.com)";

export function osmListing(
  raw: unknown,
  input: DiscoveryQuery,
  market: string,
  checkedAt: string,
) {
  const parsed = elementSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { type, id, tags } = parsed.data;
  if (!tags.name?.trim() || tags.disused === "yes" || tags.abandoned === "yes")
    return null;
  const sourceUrl = `https://www.openstreetmap.org/${type}/${id}`;
  // Preserve attribution and distinguish website fields from known social handles.
  const links = [tags.website, tags["contact:website"], tags.url];
  for (const network of ["facebook", "instagram"]) {
    const value = (tags["contact:" + network] || tags[network])?.trim();
    if (!value) continue;
    if (/^[\w.@-]+$/.test(value) && !value.includes(".com")) {
      links.push("https://www." + network + ".com/" + value.replace(/^@/, ""));
    } else if (
      /^(?:https?:\/\/)?(?:www\.)?(?:facebook|instagram)\.com\//i.test(value)
    )
      links.push(value);
  }
  const street = [tags["addr:housenumber"], tags["addr:street"]]
    .filter(Boolean)
    .join(" ");
  const locality = tags["addr:city"]
    ? [tags["addr:city"], tags["addr:state"], input.country]
        .filter(Boolean)
        .join(", ")
    : "Near " + market;
  const point = parsed.data.center ?? parsed.data;
  return listingOpportunity({
    id: "openstreetmap:" + type + "/" + id,
    name: tags.name.trim().slice(0, 300),
    industry: input.industry,
    location: [street, locality].filter(Boolean).join(", ").slice(0, 600),
    source: "openstreetmap",
    sourceUrl,
    checkedAt,
    coordinates: point.lat !== undefined && point.lon !== undefined ? {latitude:point.lat,longitude:point.lon} : undefined,
    phones: [tags.phone, tags["contact:phone"], tags.mobile, tags["contact:mobile"]],
    emails: [tags.email, tags["contact:email"]],
    whatsapp: tags["contact:whatsapp"] || tags.whatsapp,
    links,
  });
}

export async function searchOpenMap(
  input: DiscoveryQuery,
  city: DiscoveryCity,
  checkedAt: string,
  businessName?: string,
) {
  // Resolve an administrative area containing the selected GeoNames point.
  // Never send an unscoped global category query if the city has no boundary.
  let area = "";
  let scope: string;
  if (input.radiusKm === null) {
    const name = JSON.stringify(listingCityName(input, city));
    const boundary =
      'area.containing["boundary"="administrative"]["admin_level"~"^(5|6|7|8|9|10)$"]';
    area = `is_in(${city.latitude},${city.longitude})->.containing;(${boundary}["name"=${name}];${boundary}["name:en"=${name}];)->.market;`;
    scope = "(area.market)";
  } else {
    scope = `(around:${input.radiusKm * 1000},${city.latitude},${city.longitude})`;
  }
  const sets = businessName ? [
    `nwr["name"=${JSON.stringify(businessName)}][~"^(website|contact:website|url)$"~"."](around:150,${city.latitude},${city.longitude});`
  ] : lookupCategory(input.industry).tags.map(
    ([key, value]) => `nwr["${key}"="${value}"]["name"]${scope};`,
  );
  const query = `[out:json][timeout:6][maxsize:33554432];${area}(${sets.join("")});out body center ${DISCOVERY_RESULT_LIMIT * 2};`;
  const endpoint =
    process.env.DISCOVERY_OVERPASS_URL ||
    "https://overpass.private.coffee/api/interpreter";
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    headers: { "User-Agent": appAgent, Accept: "application/json" },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(7500),
    cache: "no-store",
  }).catch(() => {
    throw new HttpError(
      503,
      "OpenStreetMap could not complete this search in time. Try again shortly.",
    );
  });
  if (!response.ok)
    throw new HttpError(
      503,
      "The open map directory is temporarily unavailable. Try again shortly.",
    );
  const result = mapReply.safeParse(await response.json().catch(() => null));
  if (!result.success || result.data.remark)
    throw new HttpError(
      503,
      "The open map directory returned an incomplete search. Try again shortly.",
    );
  const rows = result.data.elements.flatMap((item): Opportunity[] => {
    const parsed = elementSchema.safeParse(item);
    if (!parsed.success) return [];
    const point = parsed.data.center ?? parsed.data;
    if (point.lat === undefined || point.lon === undefined) return [];
    const distance = distanceKm(city, {
      latitude: point.lat,
      longitude: point.lon,
    });
    if (input.radiusKm !== null && distance > input.radiusKm) return [];
    const row = osmListing(item, input, city.label, checkedAt);
    return row ? [{ ...row, distanceKm: distance }] : [];
  });
  return collectBusinesses(rows, DISCOVERY_RESULT_LIMIT);
}

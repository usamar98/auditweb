import catalogJson from "./ad-region-catalog.json";
import type { SearchAdPlatform } from "./ad-search-types";

export type AdRegion = {
  name: string;
  code?: string;
  country: string;
  countryName: string;
  countryLocationCode: number;
  locationName: string;
  locationCode: number;
  engines: SearchAdPlatform[];
};

type CountryCatalog = {
  name: string;
  locationCode: number;
  groups: { engines: string[]; regions: Record<string, number> }[];
};

// These IDs and canonical names are shared only by the engines listed for each group.
// See scripts/generate-ad-region-catalog.py for provider releases and inclusion rules.
const catalog: Record<string, CountryCatalog> = catalogJson;
const searchEngines: SearchAdPlatform[] = ["google", "bing", "yahoo"];

// Common postal or ISO subdivision abbreviations, indexed by the provider's name.
const codes: Record<string, Record<string, string>> = {
  US: {
    Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA",
    Colorado: "CO", Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC",
    Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL",
    Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA",
    Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI",
    Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT",
    Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ",
    "New Mexico": "NM", "New York": "NY", "North Carolina": "NC",
    "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
    Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC",
    "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT",
    Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
  },
  CA: {
    Alberta: "AB", "British Columbia": "BC", Manitoba: "MB", "New Brunswick": "NB",
    "Newfoundland and Labrador": "NL", "Northwest Territories": "NT", "Nova Scotia": "NS",
    Nunavut: "NU", Ontario: "ON", "Prince Edward Island": "PE", Quebec: "QC",
    Saskatchewan: "SK", Yukon: "YT",
  },
  AU: {
    "Australian Capital Territory": "ACT", "New South Wales": "NSW", "Northern Territory": "NT",
    Queensland: "QLD", "South Australia": "SA", Tasmania: "TAS", Victoria: "VIC",
    "Western Australia": "WA",
  },
  PK: {
    "Azad Jammu and Kashmir": "JK", Balochistan: "BA", "Gilgit-Baltistan": "GB",
    "Islamabad Capital Territory": "IS", "Khyber Pakhtunkhwa": "KP", Punjab: "PB", Sindh: "SD",
  },
};

const cache = new Map<string, AdRegion[]>();
function regionsFor(country: string): AdRegion[] {
  const iso = country.trim().toUpperCase();
  if (!Object.hasOwn(catalog, iso)) return [];
  const cached = cache.get(iso);
  if (cached) return cached;
  const area = catalog[iso];
  const regions = area.groups.flatMap(group => {
    const engines = searchEngines.filter(engine => group.engines.includes(engine));
    return Object.entries(group.regions).map(([name, locationCode]) => ({
      name,
      code: codes[iso]?.[name],
      country: iso,
      countryName: area.name,
      countryLocationCode: area.locationCode,
      locationName: name + "," + area.name,
      locationCode,
      engines,
    }));
  });
  cache.set(iso, regions);
  return regions;
}

function fold(value: string) {
  return value.normalize("NFKD").replace(/\p{Mark}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
}

function regionQuery(value: string, country: string) {
  const iso = country.trim().toUpperCase();
  if (!Object.hasOwn(catalog, iso)) return "";
  let query = fold(value);
  const [name, qualifier, extra] = query.split(",").map(part => part.trim());
  if (qualifier !== undefined) {
    if (extra !== undefined || (qualifier !== fold(iso) && qualifier !== fold(catalog[iso].name))) return "";
    query = name;
  }
  const prefix = iso.toLowerCase() + "-";
  return query.startsWith(prefix) ? query.slice(prefix.length) : query;
}

export function findAdRegion(value: string, country: string): AdRegion | null {
  const query = regionQuery(value, country);
  if (!query) return null;
  return regionsFor(country).find(region => fold(region.name) === query || region.code?.toLowerCase() === query) ?? null;
}

export function suggestAdRegions(value: string, country: string): AdRegion[] {
  const query = regionQuery(value, country);
  if (!query) return [];
  const regions = regionsFor(country).filter(region =>
    fold(region.name).startsWith(query) || region.code?.toLowerCase() === query,
  );
  const exact = findAdRegion(value, country);
  const ordered = exact ? [exact, ...regions.filter(region => region !== exact)] : regions;
  return ordered.slice(0, 8);
}

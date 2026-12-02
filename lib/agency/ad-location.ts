import { discoveryCityOptions } from "../server/discovery-city-options";
import { CityNotFound, resolveCity } from "../server/discovery-open-map";
import { HttpError } from "../server/http";
import { findAdRegion, suggestAdRegions, type AdRegion } from "./ad-regions";
import type { SearchAdPlatform } from "./ad-search-types";

export type AdLocation =
  | {
      kind: "city";
      label: string;
      cityName: string;
      latitude: number;
      longitude: number;
    }
  | {
      kind: "state";
      label: string;
      stateName: string;
      locationName: string;
      locationCode: number;
      country: string;
      countryName: string;
      engines: readonly SearchAdPlatform[];
    };

function stateLocation(region: AdRegion): AdLocation {
  return {
    kind: "state",
    label: `${region.name}, ${region.country}`,
    stateName: region.name,
    locationName: region.locationName,
    locationCode: region.locationCode,
    country: region.country,
    countryName: region.countryName,
    engines: region.engines,
  };
}

function qualifiedCity(value: string, country: string) {
  // US city records use postal abbreviations. Accept both Austin, TX and Austin, Texas.
  const parts = value.split(",").map((part) => part.trim());
  if (parts.length !== 2 || country !== "US" || !parts[0] || !parts[1])
    return value;
  const state = findAdRegion(parts[1], country);
  return state?.code ? `${parts[0]}, ${state.code}` : value;
}

export async function resolveAdLocation(
  value: string,
  countryCode: string,
  kind?: "auto" | "city" | "state",
): Promise<AdLocation> {
  const country = countryCode.trim().toUpperCase();
  const term = value.trim();
  const region = kind === "city" ? null : findAdRegion(term, country);
  if (kind === "state" && !region)
    throw new HttpError(
      422,
      "State or province not found in the selected country. Choose a location from the suggestions.",
    );
  if (region && (kind === "state" || term.toUpperCase() === region.code))
    return stateLocation(region);

  const ambiguous = () =>
    new HttpError(
      422,
      `Choose the city or the state from the suggestions for ${term}.`,
    );
  let city;
  try {
    city = await resolveCity(
      { city: qualifiedCity(term, country), country },
      { requireUnique: true },
    );
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 422) throw error;
    if (error instanceof CityNotFound) {
      if (region) return stateLocation(region);
      if (kind !== "city")
        throw new HttpError(
          422,
          "City or state not found in the selected country. Choose a suggestion or enter a city with its region.",
        );
    } else if (region && kind === "auto") {
      throw ambiguous();
    }
    throw error;
  }
  // Older clients sent only a city string. Retain their city resolution, while
  // the new picker asks before charging for a search with two possible scopes.
  if (region && kind === "auto") throw ambiguous();
  return { ...city, kind: "city" };
}

export async function adLocationOptions(prefix: string, countryCode: string) {
  const query = prefix.trim();
  const country = countryCode.trim().toUpperCase();
  if (query.length < 2 || query.length > 120 || !/^[A-Z]{2}$/.test(country))
    return [];
  const states = suggestAdRegions(query, country)
    .slice(0, 4)
    .map((region) => ({
      kind: "state" as const,
      value: region.name,
      label: region.name,
    }));
  const cities = await discoveryCityOptions(
    qualifiedCity(query, country),
    country,
    true,
  );
  return [
    ...states,
    ...cities.map((city) => ({
      kind: "city" as const,
      value: city,
      label: city,
    })),
  ].slice(0, 12);
}

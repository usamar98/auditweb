import type { DiscoveryQuery, Opportunity } from "../discovery/types";
import { localCity } from "../discovery/city-names";

export type Coordinates = { latitude: number; longitude: number };
export type CityCenter = Coordinates & {
  cityName?: string;
  adminCode?: string;
  namesakes?: Coordinates[];
};

const fold = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export function listingCityName(input: DiscoveryQuery, center?: CityCenter) {
  const name = center?.cityName || input.city.split(",")[0].trim();
  return input.country === "US" && /^(new york city|nyc)$/i.test(name)
    ? "New York"
    : name;
}

// Name-based directories may return another city with the same name in the
// same country. Distinguish those cities without imposing a kilometre limit.
export function matchesCity(
  input: DiscoveryQuery,
  center: CityCenter | undefined,
  locality: string | undefined | null,
  point?: Coordinates,
) {
  if (typeof locality !== "string") return false;
  const expected = listingCityName(input, center);
  if (
    fold(localCity(input.country, locality)) !==
      fold(localCity(input.country, expected)) &&
    !(center?.cityName && fold(locality) === fold(center.cityName))
  )
    return false;
  if (!center?.namesakes?.length) return true;
  if (!point) return false;
  const distance = distanceKm(center, point);
  return !center.namesakes.some((other) => distanceKm(other, point) < distance);
}

// Sources sometimes publish multiple IDs for the same named establishment
// at the same street address. Keep separate branches at different addresses.
export function collectBusinesses(rows: Opportunity[], max: number) {
  const ids = new Set<string>(),
    addresses = new Map<string, number>();
  const result: Opportunity[] = [];
  for (const row of rows) {
    if (ids.has(row.id)) continue;
    ids.add(row.id);
    const address =
      /\d/.test(row.location.split(",")[0]) && !row.location.startsWith("Near ")
        ? (row.name + "|" + row.location)
            .toLowerCase()
            .replace(/[^\p{L}\p{N}|]+/gu, "")
        : null;
    const duplicate = address ? addresses.get(address) : undefined;
    if (duplicate !== undefined) {
      // Prefer the fuller record, with its own evidence, even at the result cap.
      if (!result[duplicate].url && row.url) result[duplicate] = row;
      continue;
    }
    if (result.length >= max) continue;
    if (address) addresses.set(address, result.length);
    result.push(row);
  }
  return result;
}

const radians = Math.PI / 180;
const earthRadiusKm = 6371.0088;

export function distanceKm(center: Coordinates, point: Coordinates) {
  const dLat = (point.latitude - center.latitude) * radians;
  const dLon = (point.longitude - center.longitude) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(center.latitude * radians) *
      Math.cos(point.latitude * radians) *
      Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export function pointAtDistance(
  center: Coordinates,
  km: number,
  bearing: number,
): Coordinates {
  const arc = km / earthRadiusKm,
    angle = bearing * radians;
  const lat = center.latitude * radians,
    lon = center.longitude * radians;
  const destLat = Math.asin(
    Math.sin(lat) * Math.cos(arc) +
      Math.cos(lat) * Math.sin(arc) * Math.cos(angle),
  );
  const destLon =
    lon +
    Math.atan2(
      Math.sin(angle) * Math.sin(arc) * Math.cos(lat),
      Math.cos(arc) - Math.sin(lat) * Math.sin(destLat),
    );
  return {
    latitude: destLat / radians,
    longitude: ((destLon / radians + 540) % 360) - 180,
  };
}

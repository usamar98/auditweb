export type Coordinates = { latitude: number; longitude: number };
import type { Opportunity } from "../discovery/types";

// Sources sometimes publish multiple IDs for the same named establishment
// at the same street address. Keep separate branches at different addresses.
export function collectBusinesses(rows: Opportunity[], max: number) {
  const ids = new Set<string>(),
    addresses = new Set<string>();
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
    if (address && addresses.has(address)) continue;
    if (address) addresses.add(address);
    result.push(row);
    if (result.length === max) break;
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

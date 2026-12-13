import { DISCOVERY_RESULT_LIMIT } from "../discovery/limits";

export function adSearchConfigured() {
  return Boolean(
    process.env.DATAFORSEO_ADS_ENABLED === "true" &&
    process.env.DATAFORSEO_LOGIN?.trim() &&
    process.env.DATAFORSEO_PASSWORD?.trim(),
  );
}

export function directoryConfigured() {
  return Boolean(
    process.env.DATAFORSEO_LOGIN?.trim() &&
    process.env.DATAFORSEO_PASSWORD?.trim() &&
    process.env.DATAFORSEO_LICENSE_CONFIRMED === "true",
  );
}

export function directoryAuthorization() {
  const login = process.env.DATAFORSEO_LOGIN?.trim();
  const password = process.env.DATAFORSEO_PASSWORD?.trim();
  return "Basic " + Buffer.from(login + ":" + password).toString("base64");
}

// Only the numeric limit is safe to pass to the discovery UI.
export function googleMapsLookupLimit() {
  if (!directoryConfigured() || process.env.DATAFORSEO_MAPS_ENABLED !== "true")
    return 0;
  const limit = Number(
    process.env.DATAFORSEO_MAPS_MAX_LOOKUPS ?? DISCOVERY_RESULT_LIMIT,
  );
  return Number.isInteger(limit) && limit > 0
    ? Math.min(limit, DISCOVERY_RESULT_LIMIT)
    : 0;
}

import { HttpError } from "../server/http";

// Only the four provider adapters call these fixed paths. Credentials stay server-side.
type AdEndpoint =
  | `${"google" | "bing" | "yahoo"}/organic/live/advanced`
  | "google/ads_search/live/advanced";

export async function requestAdData(
  path: AdEndpoint,
  task: Record<string, unknown>,
  request: typeof fetch = fetch,
): Promise<unknown> {
  const login = process.env.DATAFORSEO_LOGIN?.trim();
  const password = process.env.DATAFORSEO_PASSWORD?.trim();
  if (!login || !password || process.env.DATAFORSEO_ADS_ENABLED !== "true") {
    throw new HttpError(
      503,
      "Live advertiser search requires a configured DataForSEO account.",
    );
  }
  const response = await request(`https://api.dataforseo.com/v3/serp/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization:
        "Basic " + Buffer.from(`${login}:${password}`).toString("base64"),
    },
    body: JSON.stringify([task]),
    signal: AbortSignal.timeout(26_000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok)
    throw new HttpError(503, "The advertising source is unavailable.");
  return response.json();
}

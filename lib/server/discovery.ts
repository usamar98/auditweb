import { z } from "zod";
import { HttpError, textField } from "./http";
import { checked, limit, service, type Workspace } from "./session";
const search = z.object({
  industry: textField.min(1),
  city: textField.min(1),
  country: textField
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Enter a two-letter country code."),
  minRating: z.number().min(0).max(5).optional(),
});
export interface Listing {
  name: string;
  url: string;
  industry: string;
  location: string;
  rating?: number;
  source: "dataforseo";
}
interface DiscoveryProvider {
  search(input: z.infer<typeof search>): Promise<Listing[]>;
}
const categories: Record<string, string> = {
  roofing: "roofing_contractor",
  hvac: "hvac_contractor",
  plumbing: "plumber",
  landscaping: "landscaper",
  construction: "construction_company",
  cleaning: "house_cleaning_service",
};
const dataForSeo: DiscoveryProvider = {
  async search(input) {
    const login = process.env.DATAFORSEO_LOGIN,
      password = process.env.DATAFORSEO_PASSWORD;
    if (
      !login ||
      !password ||
      process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true"
    )
      throw new HttpError(
        503,
        "Licensed business discovery needs provider credentials and an approved agreement.",
      );
    const filters: unknown[] = [
      ["address_info.city", "=", input.city],
      "and",
      ["address_info.country_code", "=", input.country.toUpperCase()],
    ];
    if (input.minRating)
      filters.push("and", ["rating.value", ">=", input.minRating]);
    const res = await fetch(
      "https://api.dataforseo.com/v3/business_data/business_listings/search/live",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization:
            "Basic " + Buffer.from(login + ":" + password).toString("base64"),
        },
        body: JSON.stringify([
          {
            categories: [
              categories[input.industry.toLowerCase()] ||
                input.industry.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
            ],
            filters,
            limit: 20,
          },
        ]),
        signal: AbortSignal.timeout(25000),
      },
    );
    if (!res.ok)
      throw new HttpError(
        502,
        "Business discovery is temporarily unavailable.",
      );
    const data = await res.json(),
      task = data.tasks?.[0];
    if (task?.status_code !== 20000)
      throw new HttpError(
        502,
        "The listing provider could not complete this search. Check your category and two-letter country code.",
      );
    const listing = z.object({
      title: z.string(),
      url: z.string().nullish(),
      category: z.string().nullish(),
      address: z.string().nullish(),
      rating: z.object({ value: z.number().nullish() }).nullish(),
    });
    return z
      .array(listing)
      .parse(task.result?.[0]?.items || [])
      .filter((v) => v.url && /^https?:\/\//i.test(v.url))
      .map((v) => ({
        name: v.title,
        url: v.url!,
        industry: v.category || input.industry,
        location: v.address || input.city,
        rating: v.rating?.value || undefined,
        source: "dataforseo",
      }));
  },
};
export async function discover(w: Workspace, raw: unknown) {
  const input = search.parse(raw),
    p = checked(await service().rpc("active_plan", { wid: w.id })),
    plan = Array.isArray(p) ? p[0] : p;
  if (!plan.discovery_limit)
    throw new HttpError(402, "Business discovery requires a paid plan.");
  if (
    !process.env.DATAFORSEO_LOGIN ||
    !process.env.DATAFORSEO_PASSWORD ||
    process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true"
  )
    throw new HttpError(
      503,
      "Licensed business discovery is not configured. You can import your own prospects.",
    );
  await limit(
    "discovery:" + w.id + ":" + new Date().toISOString().slice(0, 7),
    plan.discovery_limit,
    32 * 86400,
  );
  checked(
    await service().from("api_usage").insert({
      workspace_id: w.id,
      provider: "dataforseo",
      operation: "listing search",
      units: 1,
    }),
  );
  return { results: await dataForSeo.search(input) };
}

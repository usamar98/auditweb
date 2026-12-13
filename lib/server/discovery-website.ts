import { z } from "zod";
import { discoveryQuerySchema } from "../discovery/types";
import { listingPoint } from "../discovery/lead";
import { businessWebsiteField, mutateResearch } from "../research/profile";
import { discoveryAccess, searchDirectory } from "./discovery";
import { searchOpenMap } from "./discovery-open-map";
import { matchWebsite } from "./discovery-website-match";
import { verifiedOpportunity } from "./discovery-market-proof";
import { saveOpportunity } from "./discovery-markets";
import { HttpError, uuid } from "./http";
import { checked, limit, required, service, type Workspace } from "./session";

const signed = z.object({ saveToken: z.string().min(1).max(90) }).passthrough();

// Use the same signed observations, provider permissions and quota as Discover.
// No lookup results are written until the owner confirms the website.
export async function findLeadWebsite(w: Workspace, raw: unknown) {
  const { opportunity } = z.object({ opportunity: signed }).parse(raw);
  const item = verifiedOpportunity(w.id, opportunity, opportunity.saveToken);
  const point = listingPoint(item);
  if (item.url || !point || !item.market)
    throw new HttpError(
      400,
      "Search again for a listing with a map location, or enter the website directly.",
    );
  const query = discoveryQuerySchema.parse({ ...item.market, radiusKm: 5 });
  const center = { ...point, label: item.market.city };
  const checkedAt = new Date().toISOString();
  const { licensed, monthlyBudget } = await discoveryAccess(w.id, checkedAt);
  const useDirectory = licensed && item.source !== "dataforseo";
  if (!useDirectory && item.source === "openstreetmap")
    throw new HttpError(
      422,
      "No second directory available. Check Google Maps or search the web.",
    );
  await limit("discovery-burst:" + w.id, 5, 60);
  if (useDirectory) await monthlyBudget();
  const rows = useDirectory
    ? await searchDirectory(query, center, checkedAt, item.name)
    : await searchOpenMap(query, center, checkedAt, item.name);
  if (!useDirectory) await monthlyBudget();
  const provider = useDirectory ? "dataforseo" : "openstreetmap";
  checked(
    await service().from("api_usage").insert({
      workspace_id: w.id,
      provider,
      operation: "website lookup",
      units: 1,
    }),
  );
  return { provider, suggestion: matchWebsite(item, rows) };
}

const target = z.union([
  z.object({ prospectId: uuid, url: businessWebsiteField }).strict(),
  z.object({ opportunity: signed, url: businessWebsiteField }).strict(),
]);
export async function saveLeadWebsite(w: Workspace, raw: unknown) {
  const input = target.parse(raw);
  let pid: string;
  if ("prospectId" in input) pid = input.prospectId;
  else {
    const item = verifiedOpportunity(
      w.id,
      input.opportunity,
      input.opportunity.saveToken,
    );
    if (item.url)
      throw new HttpError(409, "This listing already includes a website.");
    const saved = await saveOpportunity(w, { opportunity: input.opportunity });
    pid =
      saved.prospectId ??
      required(
        await service().rpc("research_saved_business", {
          wid: w.id,
          listing: item.id,
        }),
      );
  }
  await mutateResearch(w, pid, { action: "website", url: input.url });
  return { prospectId: pid, website: input.url };
}

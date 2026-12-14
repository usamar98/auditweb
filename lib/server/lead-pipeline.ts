import { z } from "zod";
import { supportedStages } from "@/lib/research/intelligence";
import { checked, service, type Workspace } from "./session";
import { HttpError } from "./http";

const listQuery = z.object({
  q: z.string().trim().max(120).default(""),
  stage: z.enum(supportedStages).or(z.literal("")).default(""),
  industry: z.string().max(240).default(""),
  filter: z
    .enum(["all", "due", "high", "scored", "unverified", "ready", "won"])
    .default("all"),
  sort: z.enum(["priority", "score", "newest", "name"]).default("priority"),
  min: z.coerce.number().int().min(0).max(100).default(0),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

export async function leadPage(w: Workspace, params: URLSearchParams) {
  const { q, stage, industry, filter, sort, min, page } = listQuery.parse(
    Object.fromEntries(params),
  );
  const start = (page - 1) * 100;
  let query = service()
    .from("lead_pipeline")
    .select(
      "id,name,url,industry,location,tags,status,score,analyzed_at,created_at,follow_up_at,proposal_id,proposal_status,pending_id,sent_at,audit_id,audit_status,contacts,listing_priority" +
        (w.plan === "agency" ? ",engagement" : ""),
      { count: "exact" },
    )
    .eq("workspace_id", w.id);
  if (q)
    query = query.ilike(
      "search_text",
      "%" + q.replace(/[\\%_]/g, (value) => "\\" + value) + "%",
    );
  if (stage) query = query.eq("status", stage);
  if (industry) query = query.eq("industry", industry);
  if (min || filter === "high")
    query = query.gte("score", Math.max(min, filter === "high" ? 60 : 0));
  if (filter === "scored") query = query.not("score", "is", null);
  if (filter === "due" || filter === "ready") query = query.eq(filter, true);
  if (filter === "unverified")
    query = query.is("url", null).not("status", "in", "(Won,Lost)");
  if (filter === "won") query = query.eq("status", "Won");
  if (filter === "due") query = query.order("follow_up_at");
  if (sort === "priority")
    query = query.order("due", { ascending: false, nullsFirst: false });
  if (sort === "priority" || sort === "score")
    query = query.order("score", { ascending: false, nullsFirst: false });
  if (sort === "priority")
    query = query.order("listing_priority", { nullsFirst: false });
  if (sort === "name") query = query.order("name");
  const result = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + 99);
  if (["42P01", "PGRST205"].includes(result.error?.code || "")) {
    throw new HttpError(
      503,
      "Apply the lead workflow migration to enable full pipeline filters and reminders.",
    );
  }
  return { items: checked(result), total: result.count ?? 0 };
}

export async function wonDeals(w: Workspace) {
  const results = await service().rpc("won_deal_totals", { wid: w.id });
  if (results.error?.code === "PGRST202") return null;
  return checked(results);
}

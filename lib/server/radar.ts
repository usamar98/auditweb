import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  activeRequest,
  day,
  detectService,
  filtersSchema,
  manualClassification,
  matches,
  radarScores,
  types,
  type Filters,
  type Opportunity,
} from "../radar/model";
import { ukProcurement } from "../radar/providers";
import {
  approvedSource,
  verifyAuthorizedSource,
} from "../radar/authorized-source";
import { appUrl, hashToken, HttpError, urlField, uuid } from "./http";
import { checked, service, type Workspace } from "./session";

export const servicesFor = (w: { preferences: Record<string, unknown> }) =>
  z.array(z.string()).catch([]).parse(w.preferences.services);
export function requireRadar(w: Workspace) {
  if (w.plan === "free")
    throw new HttpError(
      402,
      "Active Buyer Radar is included with paid agency access.",
    );
}
export const parseFilters = (s: string | null) => {
  try {
    return filtersSchema.parse(JSON.parse(s || "{}"));
  } catch {
    throw new HttpError(
      400,
      "Check the opportunity filters and budget currency.",
    );
  }
};
const pageSize = 20;
type Mark = {
  opportunity_id: string;
  saved: boolean;
  prospect_id: string | null;
  prospectWebsite: string | null;
};
async function authorizedRows(wid: string | null, now?: number) {
  const db = service();
  const rows: Opportunity[] = [];
  let cursor: string | undefined;
  for (;;) {
    let query = db
      .from("radar_opportunities")
      .select("*")
      .order("id")
      .limit(250);
    if (wid === null) query = query.is("workspace_id", null);
    else if (now !== undefined) query = query.eq("workspace_id", wid);
    else query = query.or("workspace_id.is.null,workspace_id.eq." + wid);
    if (now !== undefined) {
      const at = new Date(now).toISOString();
      query = query
        .eq("status", "open")
        .eq("source_status", "available")
        .in("classification", types.slice(0, 2))
        .gt("verified_at", new Date(now - 3 * day).toISOString())
        .lte("verified_at", at)
        .or("deadline.is.null,deadline.gt." + at);
    }
    if (cursor) query = query.gt("id", cursor);
    const batch = (checked(await query) || []) as Opportunity[];
    rows.push(...batch);
    if (batch.length < 250) return rows;
    cursor = batch[batch.length - 1].id;
  }
}
export const publicActiveRows = (now: number) => authorizedRows(null, now);

export async function radarPool(
  wid: string,
  now?: number,
  publicRows?: Opportunity[],
) {
  const db = service();
  const rows =
    now === undefined
      ? await authorizedRows(wid)
      : (
          await Promise.all([
            publicRows ?? publicActiveRows(now),
            authorizedRows(wid, now),
          ])
        ).flat();
  const pullMarks = async () => {
    const result: Mark[] = [];
    const activeOnly = now !== undefined;
    const size = activeOnly ? 75 : 500;
    for (let offset = 0; !activeOnly || offset < rows.length; offset += size) {
      let query = db
        .from("radar_workspace_items")
        .select("opportunity_id,saved,prospect_id,prospects(url)")
        .eq("workspace_id", wid)
        .order("opportunity_id");
      query = activeOnly
        ? query.in(
            "opportunity_id",
            rows.slice(offset, offset + size).map((o) => o.id),
          )
        : query.range(offset, offset + size - 1);
      const page = checked(await query) || [];
      for (const mark of page) {
        const prospect = Array.isArray(mark.prospects)
          ? mark.prospects[0]
          : mark.prospects;
        result.push({
          opportunity_id: mark.opportunity_id,
          saved: mark.saved,
          prospect_id: mark.prospect_id,
          prospectWebsite: prospect?.url || null,
        });
      }
      if (!activeOnly && page.length < size) break;
    }
    return result;
  };
  const marks = await pullMarks();
  const byOpportunity = new Map(marks.map((m) => [m.opportunity_id, m]));
  return {
    rows: rows.map((row) => {
      const prospectWebsite = byOpportunity.get(row.id)?.prospectWebsite;
      return {
        ...row,
        website: prospectWebsite || row.website,
        websiteOrigin: prospectWebsite
          ? "Workspace prospect"
          : "Original source",
      };
    }),
    marks: byOpportunity,
  };
}
async function historyCounts(wid: string, now: number) {
  const db = service();
  const scope = () =>
    db
      .from("radar_opportunities")
      .select("id", { head: true, count: "exact" })
      .or("workspace_id.is.null,workspace_id.eq." + wid);
  const midnight = Date.parse(new Date(now).toISOString().slice(0, 10));
  const results = await Promise.all([
    scope().gt("created_at", new Date(now - 7 * day).toISOString()),
    scope()
      .gte("created_at", new Date(midnight).toISOString())
      .lt("created_at", new Date(midnight + day).toISOString()),
    db
      .from("radar_workspace_items")
      .select("opportunity_id", { head: true, count: "exact" })
      .eq("workspace_id", wid)
      .eq("saved", true),
  ]);
  for (const result of results) checked<unknown>(result);
  return {
    new: results[0].count ?? 0,
    today: results[1].count ?? 0,
    saved: results[2].count ?? 0,
  };
}
export async function radarCatalog(
  w: Workspace,
  filters: Filters,
  page: number,
) {
  const db = service();
  const now = Date.now(),
    activeOnly = filters.only === "active";
  const [pool, searches, state, history] = await Promise.all([
    radarPool(w.id, activeOnly ? now : undefined),
    db
      .from("radar_searches")
      .select("id,name,filters,frequency,email_enabled")
      .eq("workspace_id", w.id)
      .order("name")
      .then(checked),
    db
      .from("radar_source_state")
      .select("last_success,last_error,watermark,retry_at")
      .eq("source", "uk-ft")
      .single()
      .then(checked),
    activeOnly ? historyCounts(w.id, now) : null,
  ]);
  const services = servicesFor(w);
  const all = pool.rows.map((o) => ({
    ...o,
    canVerify:
      o.source === "manual" &&
      approvedSource(
        o.source_url,
        process.env.RADAR_AUTHORIZED_SOURCE_HOSTS || "",
      ),
    saved: pool.marks.get(o.id)?.saved || false,
    prospectId: pool.marks.get(o.id)?.prospect_id || null,
    active: activeRequest(o, now),
    scores: radarScores(o, services, now),
  }));
  const rows = all
    .filter((o) => matches(o, filters, services, o.saved, now))
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        b.scores.intent - a.scores.intent ||
        b.created_at.localeCompare(a.created_at) ||
        b.id.localeCompare(a.id),
    );
  return {
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
    total: rows.length,
    page,
    pageSize,
    searches,
    state,
    enabled: ukProcurement.healthCheck() === "enabled",
    counts: {
      new: all.filter((o) => now - Date.parse(o.created_at) < 7 * day).length,
      active: all.filter((o) => o.active).length,
      relevant: all.filter((o) => o.active && o.scores.relevance).length,
      today: all.filter(
        (o) =>
          o.created_at.slice(0, 10) ===
          new Date(now).toISOString().slice(0, 10),
      ).length,
      saved: all.filter((o) => o.saved).length,
      budget: all.filter((o) => o.active && o.budget_status !== "unknown")
        .length,
      ...history,
    },
  };
}
const manual = z
  .object({
    title: z.string().trim().min(3).max(400),
    sourceUrl: urlField,
    buyer: z.string().trim().max(250).optional(),
    website: urlField.optional(),
    evidence: z.string().trim().min(10).max(1500),
    country: z.string().trim().max(80).optional(),
    location: z.string().trim().max(200).optional(),
    industry: z.string().trim().max(160).optional(),
    published: z.iso.date().optional(),
    deadline: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();
export function unsubscribeToken(id: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key)
    throw new HttpError(503, "The workspace database needs configuration.");
  return createHmac("sha256", key)
    .update("radar-unsubscribe:" + id)
    .digest("base64url");
}
export async function radarAction(w: Workspace, raw: unknown) {
  requireRadar(w);
  const input = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("manual"),
        rows: z.array(manual).min(1).max(100),
      }),
      z.object({ action: z.literal("verify"), id: uuid }),
      z.object({ action: z.enum(["save", "unsave", "prospect"]), id: uuid }),
      z.object({
        action: z.literal("workflow"),
        id: uuid,
        step: z.enum([
          "research",
          "contacts",
          "audit",
          "redesign",
          "pitch",
          "proposal",
        ]),
      }),
      z.object({
        action: z.literal("search"),
        id: uuid.optional(),
        name: z.string().trim().min(1).max(80),
        filters: filtersSchema,
        frequency: z.enum(["off", "daily", "weekly"]),
        email: z.boolean(),
      }),
      z.object({ action: z.literal("delete-search"), id: uuid }),
    ])
    .parse(raw);
  const db = service();
  if (input.action === "manual") {
    const seen = new Set<string>(),
      rows = [];
    for (const source of input.rows) {
      const link = new URL(source.sourceUrl);
      link.hash = "";
      const key = hashToken(link.href);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        workspace_id: w.id,
        source: "manual",
        external_id: key,
        source_url: link.href,
        title: source.title,
        summary: source.evidence,
        buyer: source.buyer || null,
        website: source.website || null,
        industry: source.industry || null,
        location: source.location || null,
        country: source.country?.toUpperCase() || null,
        published_at: source.published || null,
        deadline: source.deadline || null,
        classification: manualClassification(source.evidence),
        service: detectService(source.evidence),
        evidence: source.evidence,
        verified_at: null,
        source_status: "unverified",
        status: "unknown",
        updated_source_at: new Date().toISOString(),
      });
    }
    const result = await db
      .from("radar_opportunities")
      .upsert(rows, { onConflict: "workspace_id,source,external_id" });
    if (result.error?.message === "Radar intake limit reached")
      throw new HttpError(
        409,
        "This workspace's Radar import limit is 5,000 records.",
      );
    checked(result);
    return { count: rows.length };
  }
  if (input.action === "verify") {
    const row = checked(
      await db
        .from("radar_opportunities")
        .select("source_url,evidence,deadline,published_at,updated_source_at")
        .eq("id", input.id)
        .eq("workspace_id", w.id)
        .eq("source", "manual")
        .single(),
    );
    const domains = process.env.RADAR_AUTHORIZED_SOURCE_HOSTS || "";
    if (!row || !approvedSource(row.source_url, domains))
      throw new HttpError(403, "This source requires operator authorization.");
    const { limit } = await import("./session");
    await limit("radar-source-verify:" + w.id, 20, 3600);
    let update;
    try {
      update = await verifyAuthorizedSource(
        row.source_url,
        row.evidence,
        domains,
      );
    } catch {
      checked(
        await db
          .from("radar_opportunities")
          .update({ source_status: "unavailable", status: "unknown" })
          .eq("workspace_id", w.id)
          .eq("id", input.id)
          .eq("updated_source_at", row.updated_source_at),
      );
      throw new HttpError(422, "The approved source could not be verified.");
    }
    const result = checked(
      await db
        .from("radar_opportunities")
        .update({
          ...update,
          verified_at: new Date().toISOString(),
          deadline:
            row.deadline && row.evidence.includes(row.deadline.slice(0, 10))
              ? row.deadline
              : null,
          published_at:
            row.published_at &&
            row.evidence.includes(row.published_at.slice(0, 10))
              ? row.published_at
              : null,
        })
        .eq("workspace_id", w.id)
        .eq("id", input.id)
        .eq("updated_source_at", row.updated_source_at)
        .select("id")
        .maybeSingle(),
    );
    if (!result)
      throw new HttpError(
        409,
        "The record changed while checking its source. Try again.",
      );
    return update;
  }
  if (input.action === "search") {
    const id = input.id || randomUUID();
    const data = {
      name: input.name,
      filters: input.filters,
      frequency: input.frequency,
      email_enabled: input.email && input.frequency !== "off",
      next_run: new Date().toISOString(),
    };
    if (input.id)
      checked(
        await db
          .from("radar_searches")
          .update(data)
          .eq("id", id)
          .eq("workspace_id", w.id)
          .select("id")
          .single(),
      );
    else {
      const r = await db.from("radar_searches").insert({
        ...data,
        id,
        workspace_id: w.id,
        unsubscribe_digest: hashToken(unsubscribeToken(id)),
      });
      if (r.error?.message === "Radar search limit reached")
        throw new HttpError(
          409,
          "A workspace can store up to 20 Radar searches.",
        );
      if (r.error?.code === "23505")
        throw new HttpError(409, "Choose a different saved search name.");
      checked(r);
    }
    return { id };
  }
  if (input.action === "delete-search") {
    checked(
      await db
        .from("radar_searches")
        .delete()
        .eq("id", input.id)
        .eq("workspace_id", w.id),
    );
    return {};
  }
  if (input.action === "workflow") {
    const id = checked(
      await db.rpc("radar_save_item", {
        wid: w.id,
        oid: input.id,
        save_it: true,
        convert: true,
      }),
    );
    const profile = "/dashboard/prospects/" + id;
    if (input.step === "research" || input.step === "contacts")
      return { url: profile + (input.step === "contacts" ? "#contacts" : "") };
    const prospect = checked(
      await db
        .from("prospects")
        .select("url")
        .eq("workspace_id", w.id)
        .eq("id", id)
        .single(),
    );
    if (!prospect?.url)
      throw new HttpError(
        409,
        "Add the buyer's verified website in its prospect workspace first.",
      );
    const { act } = await import("./actions");
    if (input.step === "audit") {
      const audit = (await act(w, "audit", { prospectId: id })) as {
        id: string;
      };
      const { scheduleAuditWork } = await import("./audit-dispatch");
      scheduleAuditWork();
      return { url: "/dashboard/audits/" + audit.id };
    }
    const audit = checked(
      await db
        .from("website_audits")
        .select("id")
        .eq("workspace_id", w.id)
        .eq("prospect_id", id)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    if (!audit)
      throw new HttpError(
        409,
        "Run a website audit first. These sales tools use its recorded findings.",
      );
    if (input.step === "pitch") {
      await act(w, "outreach", {
        auditId: audit.id,
        format: "RFP response outline",
        tone: "Professional",
      });
      return { url: profile };
    }
    const design =
      input.step === "proposal"
        ? checked(
            await db
              .from("redesign_projects")
              .select("id")
              .eq("workspace_id", w.id)
              .eq("audit_id", audit.id)
              .limit(1)
              .maybeSingle(),
          )
        : null;
    const generated = (await act(w, input.step, {
      auditId: audit.id,
      redesignId: design?.id,
    })) as { id: string };
    return {
      url:
        "/dashboard/" +
        (input.step === "proposal" ? "proposals" : "redesigns") +
        "/" +
        generated.id,
    };
  }
  return {
    prospectId: checked(
      await db.rpc("radar_save_item", {
        wid: w.id,
        oid: input.id,
        save_it: input.action !== "unsave",
        convert: input.action === "prospect",
      }),
    ),
  };
}
export const unsubscribeUrl = (id: string) =>
  appUrl() + "/api/radar/unsubscribe?token=" + unsubscribeToken(id);

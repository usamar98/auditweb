import { z } from "zod";
import { opportunitySchema } from "../discovery/types";
import {
  activeRequest,
  radarScores,
  type Opportunity as RadarOpportunity,
} from "../radar/model";
import type { AuditResult } from "../intelligence/types";
import { hashToken, HttpError, uuid, urlField } from "../server/http";
import { owned } from "../server/records";
import {
  checked,
  required,
  service,
  limit,
  type Workspace,
} from "../server/session";
import { collectBusinessContacts, contactDigest } from "./contacts-server";
import { isBusinessWebsite } from "./business-host";
import {
  compareAudits,
  comparisonSection,
  researchScores,
  type ComparisonReport,
  type ResearchContact,
} from "./intelligence";

const contactFields = "id,kind,value,source_url,observed_at,verification";
export const businessWebsiteField = urlField.refine(
  (value) => isBusinessWebsite(new URL(value)),
  "Enter the business’s own website. Map, directory and social links cannot be used here.",
);
const actions = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("enrich"),
    reuseRecent: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("contact"),
    kind: z.enum(["decision_maker", "email", "phone"]),
    value: z.string().trim().min(3).max(160),
    source: urlField,
  }),
  z.object({ action: z.literal("remove"), id: uuid, suppress: z.boolean() }),
  z.object({ action: z.literal("website"), url: businessWebsiteField }),
  z.object({ action: z.literal("remind"), date: z.iso.datetime().nullable() }),
  z.object({
    action: z.literal("compare"),
    peers: z.array(uuid).min(1).max(3),
  }),
  z.object({ action: z.literal("attach"), reportId: uuid, proposalId: uuid }),
]);
const latestAudit = async (wid: string, pid: string) =>
  checked(
    await service()
      .from("website_audits")
      .select("id,url,result,created_at")
      .eq("workspace_id", wid)
      .eq("prospect_id", pid)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
function servicesFor(w: Workspace) {
  return z.array(z.string()).catch([]).parse(w.preferences.services);
}

export async function prospectProfile(w: Workspace, pid: string, page = 1) {
  const db = service(),
    wid = w.id,
    start = (page - 1) * 40;
  const p = await owned("prospects", wid, pid);
  const history = <Fields extends string>(table: string, fields: Fields) =>
    db
      .from(table)
      .select(fields)
      .eq("workspace_id", wid)
      .eq("prospect_id", pid)
      .order("created_at", { ascending: false })
      .order("id")
      .range(start, start + 39)
      .then(required);
  const [
    contacts,
    latest,
    audits,
    proposals,
    designs,
    notes,
    reports,
    source,
    linkedRadar,
    drafts,
    clips,
    sponsoredObservations,
  ] = await Promise.all([
    db
      .from("prospect_contacts")
      .select(contactFields)
      .eq("workspace_id", wid)
      .eq("prospect_id", pid)
      .order("kind")
      .limit(80)
      .then(checked),
    latestAudit(wid, pid),
    history("website_audits", "id,status,url,created_at"),
    history("proposals", "id,title,status,audit_id,created_at"),
    history("redesign_projects", "id,title,created_at"),
    history("prospect_notes", "id,body,created_at"),
    history("competitor_reports", "id,report,created_at"),
    db
      .from("businesses")
      .select("source")
      .eq("workspace_id", wid)
      .eq("id", p.business_id)
      .maybeSingle()
      .then(checked),
    w.plan === "free"
      ? Promise.resolve([])
      : db
          .from("radar_workspace_items")
          .select("opportunity_id")
          .eq("workspace_id", wid)
          .eq("prospect_id", pid)
          .limit(20)
          .then(checked),
    db
      .from("outreach_drafts")
      .select(
        "id,format,body,created_at,website_audits!inner(prospect_id,workspace_id)",
      )
      .eq("workspace_id", wid)
      .eq("website_audits.prospect_id", pid)
      .eq("website_audits.workspace_id", wid)
      .order("created_at", { ascending: false })
      .order("id")
      .range(start, start + 39)
      .then(required),
    db
      .from("pitch_clips")
      .select("audit_id,website_audits!inner(prospect_id,workspace_id)")
      .eq("workspace_id", wid)
      .eq("website_audits.workspace_id", wid)
      .eq("website_audits.prospect_id", pid)
      .not("asset", "is", null)
      .limit(40)
      .then(required),
    db
      .from("discovery_saved")
      .select("listing_id,opportunity")
      .eq("workspace_id", wid)
      .eq("prospect_id", pid)
      .like("listing_id", "sponsored-ad:%")
      .order("created_at", { ascending: false })
      .order("listing_id")
      .limit(12)
      .then(required),
  ]);
  const standalone = proposals.filter((p) => !p.audit_id).map((p) => p.id);
  const introductions = standalone.length
    ? required(
        await db
          .from("outreach_drafts")
          .select("id,format,body,created_at")
          .eq("workspace_id", wid)
          .is("audit_id", null)
          .in("proposal_id", standalone),
      )
    : [];
  const radar = linkedRadar?.length
    ? required(
        await db
          .from("radar_opportunities")
          .select("*")
          .in(
            "id",
            linkedRadar.map((r) => r.opportunity_id),
          )
          .or("workspace_id.is.null,workspace_id.eq." + wid),
      )
    : [];
  const audit = (latest?.result as AuditResult | null) || null,
    agencyServices = servicesFor(w);
  const requests = (radar as RadarOpportunity[]).filter((o) =>
    activeRequest(o),
  );
  const buyerIntent = requests.length
    ? Math.max(...requests.map((o) => radarScores(o, agencyServices).intent))
    : null;
  return {
    prospect: p,
    page,
    videos: clips.map((c) => ({ auditId: c.audit_id })),
    source: source?.source || null,
    contacts,
    sponsoredAds: sponsoredObservations.flatMap((row) => {
      const parsed = opportunitySchema.safeParse(row.opportunity);
      if (
        !parsed.success ||
        parsed.data.id !== row.listing_id ||
        parsed.data.source !== "dataforseo"
      )
        return [];
      const { id, location, checkedAt, evidence } = parsed.data;
      return [{ id, location, checkedAt, evidence }];
    }),
    radar: radar.map((r) => ({
      title: r.title,
      url: r.source_url,
      classification: r.classification,
      evidence: r.evidence,
    })),
    scores: researchScores(
      audit,
      agencyServices,
      contacts as ResearchContact[],
      buyerIntent,
    ),
    technologies: audit?.technologies || [],
    observedAt: audit?.observedAt || null,
    reviewedUrl: audit?.url || null,
    findings: audit?.findings || [],
    audits,
    proposals,
    designs,
    notes,
    reports,
    drafts: [...drafts, ...introductions].sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    ),
  };
}
export async function enrichProspectContacts(
  wid: string,
  plan: string,
  pid: string,
  reuseHours = 0,
) {
  const p = await owned("prospects", wid, pid);
  if (!p.url) throw new HttpError(409, "Add a business website first.");
  const age = p.last_contact_check
    ? Date.now() - Date.parse(p.last_contact_check)
    : Infinity;
  if (reuseHours > 0 && age < reuseHours * 3600000)
    return { count: 0, reused: true };
  if (age < 60000)
    throw new HttpError(
      429,
      "The contact page was checked within the last minute.",
    );
  const allowance = required(
    await service()
      .from("agency_resource_limits")
      .select("daily_contact_checks")
      .eq("plan_id", plan)
      .single(),
  ).daily_contact_checks;
  if (!Number.isInteger(allowance) || allowance <= 0)
    throw new HttpError(
      402,
      "Website contact checks are unavailable on this plan.",
    );
  await limit("research-contacts:" + wid, allowance, 86400);
  const { items, date } = await collectBusinessContacts(p.url);
  const saved = required(
    await service().rpc("record_research_contacts", {
      wid,
      pid,
      items: items.map((c) => ({
        ...c,
        digest: contactDigest(wid, c.kind, c.value),
      })),
      checked_at: date,
    }),
  );
  return { count: Number(saved), reused: false };
}

async function comparisonSite(wid: string, id: string) {
  const [prospect, latest, listing] = await Promise.all([
    owned("prospects", wid, id),
    latestAudit(wid, id),
    service()
      .from("discovery_saved")
      .select("opportunity")
      .eq("workspace_id", wid)
      .eq("prospect_id", id)
      .not("opportunity->>reviewCount", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(checked),
  ]);
  if (!latest?.result)
    throw new HttpError(
      409,
      `Complete a website audit for ${prospect.name} before comparing it.`,
    );
  const result: AuditResult = latest.result;
  const opportunity = listing?.opportunity;
  return {
    id,
    name: String(prospect.name),
    url: result.url,
    date: result.observedAt,
    audit: result,
    reviewEvidence:
      typeof opportunity?.reviewCount === "number"
        ? { url: opportunity.sourceUrl, date: opportunity.checkedAt }
        : undefined,
    reviews:
      typeof opportunity?.reviewCount === "number"
        ? opportunity.reviewCount
        : null,
  };
}
// A preview only reuses audited sites in the same workspace. The owner
// confirms the peers before saving a report or attaching one to a draft.
export async function suggestedComparison(w: Workspace, pid: string) {
  if (w.plan === "free") return { report: null };
  const lead = await owned("prospects", w.id, pid);
  if (!lead.industry || !lead.url || !lead.analyzed_at) return { report: null };
  const rows = required(
    await service()
      .from("prospects")
      .select("id,url,location")
      .eq("workspace_id", w.id)
      .eq("industry", lead.industry)
      .neq("id", pid)
      .not("analyzed_at", "is", null)
      .not("url", "is", null)
      .order("analyzed_at", { ascending: false })
      .limit(30),
  );
  const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
  const used = new Set([host(lead.url)]);
  const peers = rows
    .sort(
      (a, b) =>
        Number(b.location === lead.location) -
        Number(a.location === lead.location),
    )
    .filter((p) => {
      const site = host(p.url);
      if (used.has(site)) return false;
      used.add(site);
      return true;
    })
    .slice(0, 3);
  if (!peers.length) return { report: null };
  const [subject, ...others] = await Promise.all(
    [pid, ...peers.map((p) => p.id)].map((id) => comparisonSite(w.id, id)),
  );
  return { report: compareAudits(subject, others) };
}
export async function mutateResearch(w: Workspace, pid: string, raw: unknown) {
  const input = actions.parse(raw),
    wid = w.id,
    db = service();
  if (input.action === "enrich")
    return enrichProspectContacts(
      wid,
      w.plan,
      pid,
      input.reuseRecent ? 7 * 24 : 0,
    );
  await owned("prospects", wid, pid);
  if (input.action === "website") {
    const r = await db.rpc("set_research_website", {
      wid,
      pid,
      address: input.url,
    });
    if (r.error?.message === "Prospect needs an empty website field")
      throw new HttpError(
        409,
        "This prospect already has a website. Refresh to see the saved address.",
      );
    if (r.error?.code === "23505")
      throw new HttpError(
        409,
        "This website already belongs to another prospect.",
      );
    checked(r);
    return { saved: true };
  }
  if (input.action === "remind") {
    checked(
      await db
        .from("prospects")
        .update({ follow_up_at: input.date })
        .eq("workspace_id", wid)
        .eq("id", pid),
    );
    return { saved: true };
  }
  if (input.action === "remove") {
    checked(
      await db.rpc("remove_research_contact", {
        wid,
        pid,
        cid: input.id,
        suppress: input.suppress,
      }),
    );
    return { saved: true };
  }
  if (input.action === "contact") {
    const date = new Date().toISOString();
    if (input.kind === "email") z.email().parse(input.value);
    if (input.kind === "phone" && !/^\+?[\d\s().-]{7,30}$/.test(input.value))
      throw new HttpError(400, "Enter a business phone number.");
    const item = {
      kind: input.kind,
      value: input.value,
      source_url: input.source,
      observed_at: date,
      verification: "Workspace supplied · unverified",
      digest: contactDigest(wid, input.kind, input.value),
    };
    return {
      count: checked(
        await db.rpc("record_research_contacts", {
          wid,
          pid,
          items: [item],
          checked_at: null,
        }),
      ),
    };
  }
  if (w.plan === "free")
    throw new HttpError(402, "Competitor reports require paid access.");
  if (input.action === "attach") {
    const row = await owned("competitor_reports", wid, input.reportId);
    if (row.prospect_id !== pid)
      throw new HttpError(404, "Comparison not found.");
    checked(
      await db.rpc("attach_competitor_report", {
        wid,
        pid,
        report_id: input.reportId,
        proposal: input.proposalId,
        content: comparisonSection(row.report as ComparisonReport),
      }),
    );
    return { id: input.proposalId };
  }
  if (new Set([pid, ...input.peers]).size !== input.peers.length + 1)
    throw new HttpError(400, "Choose distinct competitor businesses.");
  const [subject, ...peers] = await Promise.all(
    [pid, ...input.peers].map((id) => comparisonSite(wid, id)),
  );
  const report = compareAudits(subject, peers);
  const saved = required(
    await db
      .from("competitor_reports")
      .upsert(
        {
          workspace_id: wid,
          prospect_id: pid,
          fingerprint: hashToken(JSON.stringify(report)),
          report,
        },
        { onConflict: "workspace_id,prospect_id,fingerprint" },
      )
      .select("id")
      .single(),
  );
  return { id: saved.id, report };
}
export async function exportContacts(wid: string, pid: string) {
  await owned("prospects", wid, pid);
  const escape = (v: string) =>
    '"' + (/^[\s]*[=+@-]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  const lines = [
    ["Type", "Value", "Source URL", "Last observed", "Verification"],
  ];
  let cursor: string | null = null;
  do {
    let query = service()
      .from("prospect_contacts")
      .select(contactFields)
      .eq("workspace_id", wid)
      .eq("prospect_id", pid)
      .order("id")
      .limit(500);
    if (cursor) query = query.gt("id", cursor);
    const contacts = required(await query);
    lines.push(
      ...contacts.map((c) => [
        c.kind,
        c.value,
        c.source_url,
        c.observed_at,
        c.verification,
      ]),
    );
    cursor = contacts.length === 500 ? contacts[499].id : null;
  } while (cursor);
  return new Response(lines.map((r) => r.map(escape).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="business-contacts.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}

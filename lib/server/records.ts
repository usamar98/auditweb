import {
  required,
  checked,
  service,
  signedMedia,
  type Workspace,
} from "./session";
import { HttpError } from "./http";

export async function owned(table: string, wid: string, id: string) {
  const row = checked(
    await service()
      .from(table)
      .select("*")
      .eq("workspace_id", wid)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) throw new HttpError(404, "Record not found.");
  return row;
}
async function rows(
  table: string,
  wid: string,
  columns = "*",
  start = 0,
  size = 100,
) {
  return checked(
    await service()
      .from(table)
      .select(columns)
      .eq("workspace_id", wid)
      .order("created_at", { ascending: false })
      .range(start, start + size - 1),
  );
}
export async function branding(wid: string) {
  const b = required(
    await service()
      .from("agency_branding")
      .select("name,color,website,contact_email,booking_url,currency,logo_path")
      .eq("workspace_id", wid)
      .single(),
  );
  return { ...b, logo_url: await signedMedia(b.logo_path) };
}
export async function snapshot(w: Workspace, page: number) {
  const db = service(),
    wid = w.id,
    offset = (page - 1) * 100;
  const count = async (
    table: string,
    col?: string,
    v?: string,
    min = false,
  ) => {
    let q = db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", wid);
    if (col) q = min ? q.gte(col, v) : q.eq(col, v);
    const res = await q;
    checked(res);
    return res.count || 0;
  };
  const [
    prospects,
    audits,
    proposals,
    redesigns,
    monitoring,
    events,
    notifications,
    activity,
    brand,
    credits,
    totals,
    notes,
    monitoringEvents,
    evidence,
    billing,
    reminders,
  ] = await Promise.all([
    rows("prospects", wid, "*", offset),
    rows(
      "website_audits",
      wid,
      "id,prospect_id,url,status,error,created_at,updated_at",
      offset,
    ),
    rows("proposals", wid, "*", offset),
    rows("redesign_projects", wid, "*", offset),
    rows("monitoring_targets", wid),
    w.plan === "agency" ? rows("proposal_events", wid) : [],
    rows("notifications", wid),
    rows("activity_logs", wid),
    branding(wid),
    db.rpc("sync_credits", { wid }).then(checked),
    Promise.all([
      count("prospects"),
      count("prospects", "score", "60", true),
      count("website_audits", "status", "completed"),
      count("proposals"),
      count("proposal_events", "event", "viewed"),
      count("proposal_events", "event", "meeting"),
    ]),
    rows("prospect_notes", wid),
    rows("monitoring_events", wid),
    rows("business_evidence", wid),
    db.rpc("billing_state", { wid }).then(checked),
    db.from("prospects")
      .select("id,name,status,follow_up_at")
      .eq("workspace_id", wid)
      .lte("follow_up_at", new Date().toISOString())
      .not("status", "in", "(Won,Lost)")
      .order("follow_up_at")
      .limit(8),
  ]);
  const bal = Array.isArray(credits) ? credits[0] : credits;
  const [np, no, na, nprop, nv, nm] = totals;
  return {
    workspace: w,
    dueFollowUps: reminders.error?.code === "42703" ? [] : checked(reminders),
    billing,
    preferences: w.preferences,
    branding: brand,
    credits: bal,
    metrics: {
      prospects: np,
      opportunities: no,
      audits: na,
      proposals: nprop,
      views: nv,
      meetings: nm,
      credits: Math.max(0, bal.allowance + bal.extra),
    },
    prospects,
    audits,
    proposals,
    redesigns,
    monitoring,
    events,
    notifications,
    activity,
    notes,
    monitoringEvents,
    evidence,
    page,
    pageSize: 100,
  };
}
export async function auditDetail(wid: string, id: string) {
  const audit = await owned("website_audits", wid, id);
  const prospect = await owned("prospects", wid, audit.prospect_id);
  const { token_hash: privateToken, ...safeAudit } = audit;
  void privateToken;
  return {
    audit: safeAudit,
    prospect,
    screenshot: await signedMedia(audit.screenshot_path),
  };
}
export async function proposalDetail(wid: string, id: string, shared = false) {
  const proposal = await owned("proposals", wid, id);
  if (shared && proposal.status !== "published")
    throw new HttpError(404, "Proposal not found.");
  const [sections, brand, redesign, audit, prospect, events, plan] =
    await Promise.all([
      service()
        .from("proposal_sections")
        .select("key,title,body,enabled,position")
        .eq("workspace_id", wid)
        .eq("proposal_id", id)
        .order("position")
        .then(required),
      branding(wid),
      proposal.redesign_id
        ? owned("redesign_projects", wid, proposal.redesign_id)
        : null,
      proposal.audit_id ? owned("website_audits", wid, proposal.audit_id) : null,
      owned("prospects", wid, proposal.prospect_id),
      shared
        ? []
        : service()
            .from("proposal_events")
            .select("event,created_at,section")
            .eq("workspace_id", wid)
            .eq("proposal_id", id)
            .order("created_at", { ascending: false })
            .limit(100)
            .then(checked),
      service().rpc("active_plan", { wid }).then(checked),
    ]);
  const p = Array.isArray(plan) ? plan[0] : plan;
  let hasPitchVideo = false;
  if (proposal.audit_id && (!shared || sections.some(s=>s.enabled && s.key==="video"))) {
    const clip=await service().from("pitch_clips").select("audit_id").eq("workspace_id",wid)
      .eq("audit_id",proposal.audit_id).not("asset","is",null).maybeSingle();
    if(clip.error?.code!=="PGRST205" && clip.error?.code!=="42P01")hasPitchVideo=!!checked(clip);
  }
  const active = shared ? sections.filter((s) => s.enabled && (s.key!=="video" || hasPitchVideo)) : sections;
  const enabled = (pattern: RegExp) =>
    !shared || active.some((s) => pattern.test(s.key));
  return {
    proposal: shared
      ? {
          title: proposal.title,
          price: enabled(/price|pricing|investment/i) ? proposal.price : null,
          currency: proposal.currency,
          timeline: enabled(/timeline/i) ? proposal.timeline : null,
          roi: enabled(/roi/i) ? proposal.roi : null,
          status: proposal.status,
          acceptsResponse: proposal.sales_terms?.enabled === true && active.some((s) => s.key === "pricing"),
        }
      : proposal,
    sections: active,
    ...(!shared
      ? { hasPitchVideo, followUpAt: prospect.follow_up_at, stage: prospect.status }
      : {}),
    branding: enabled(/^contact$/i)
      ? brand
      : { ...brand, contact_email: null, booking_url: null },
    redesign:
      enabled(/design|concept/i) && redesign
        ? { title: redesign.title, content: redesign.content }
        : null,
    findings: enabled(/finding|audit|evidence/i)
      ? audit?.result?.findings || []
      : [],
    screenshot: audit && enabled(/screenshot|current|audit/i)
      ? await signedMedia(audit.screenshot_path)
      : null,
    prospect: {
      name: prospect.name,
      url: prospect.url,
      industry: prospect.industry,
    },
    events: p.analytics ? events : [],
    attribution: !p.white_label,
  };
}
export async function shareRecord(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new HttpError(404, "Proposal not found.");
  const { hashToken } = await import("./http");
  const link = checked(
    await service()
      .from("proposal_share_links")
      .select("proposal_id, workspace_id")
      .eq("token_hash", hashToken(token))
      .is("revoked_at", null)
      .maybeSingle(),
  );
  if (!link) throw new HttpError(404, "Proposal not found.");
  return link;
}

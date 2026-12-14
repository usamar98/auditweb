"use client";

import { LeadLink } from "./lead-navigation";
import { QuickPitch } from "./quick-pitch";
import type { Prospect } from "./types";

export type PipelineLead = Prospect & {
  proposal_id?: string | null;
  proposal_status?: string | null;
  pending_id?: string | null;
  sent_at?: string | null;
  engagement?: string | null;
  audit_id?: string | null;
  audit_status?: string | null;
  contacts?: number;
  listing_priority?: string | null;
};

export function nextAction(p: PipelineLead, now: number) {
  const profile = "/dashboard/prospects/" + p.id;
  if (p.status === "Won" || p.status === "Lost")
    return { title: "View history", href: profile + "#activity" };
  if (p.follow_up_at && Date.parse(p.follow_up_at) <= now)
    return { title: "Follow up", href: profile + "#follow-up" };
  if (p.pending_id)
    return {
      title: "Pitch progress",
      href: "/dashboard/proposals?preparing=" + p.pending_id,
    };
  if (p.proposal_id)
    return {
      title: p.sent_at
        ? "View pitch"
        : p.proposal_status === "published"
          ? "Share pitch"
          : "Review pitch",
      href: "/dashboard/proposals/" + p.proposal_id,
    };
  if (!p.url) return { title: "Verify website", href: profile };
  if (p.audit_id && ["queued", "running"].includes(p.audit_status || ""))
    return { title: "Audit progress", href: "/dashboard/audits/" + p.audit_id };
  return null;
}

export function LeadNextStep({
  lead,
  now,
}: {
  lead: PipelineLead;
  now: number;
}) {
  const next = nextAction(lead, now);
  return next ? (
    <LeadLink className="wk-secondary" href={next.href}>
      {next.title}
    </LeadLink>
  ) : (
    <QuickPitch prospectId={lead.id} website={lead.url} name={lead.name} />
  );
}

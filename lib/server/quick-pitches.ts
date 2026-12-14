import { z } from "zod";
import type { ProposalSection } from "@/lib/intelligence/types";
import { pitchContent } from "@/lib/sales/pitch";
import { templates, type SalesTemplate } from "@/lib/sales/types";
import { checked, required, service, type Workspace } from "./session";
import { HttpError, uuid } from "./http";
import { owned } from "./records";
import { saveOpportunity } from "./discovery-markets";

const options = z.object({
  template: z.enum(templates),
  price: z.number().nonnegative().max(1e12).nullable(),
  timeline: z.string().trim().max(300),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
const input = z
  .object({
    id: uuid,
    prospectId: uuid.optional(),
    opportunity: z.object({ saveToken: z.string() }).passthrough().optional(),
    website: z.string().max(2048).nullable(),
    confirmedNewSite: z.boolean().optional(),
    options,
    maxCredits: z.literal([0, 1]),
  })
  .refine(
    (v) => Boolean(v.prospectId) !== Boolean(v.opportunity),
    "Choose one business.",
  );

type RequestRow = {
  workspace_id: string;
  id: string;
  prospect_id: string;
  audit_id: string | null;
  proposal_id: string | null;
  options: z.infer<typeof options>;
};

export async function applyServiceTemplate(
  wid: string,
  template: SalesTemplate,
  sections: ProposalSection[],
) {
  const saved = await service()
    .from("proposal_service_templates")
    .select("scope,deliverables")
    .eq("workspace_id", wid)
    .eq("template", template)
    .maybeSingle();
  if (saved.error?.code === "PGRST205" || saved.error?.code === "42P01") return;
  const custom = checked(saved);
  if (custom)
    for (const section of sections) {
      if (section.key === "scope" && custom.scope)
        section.body += "\n\n" + custom.scope;
      if (section.key === "deliverables" && custom.deliverables)
        section.body = custom.deliverables;
    }
}

async function finishPitch(row: RequestRow) {
  if (row.proposal_id) return row.proposal_id;
  const wid = row.workspace_id,
    db = service();
  const audit = row.audit_id
    ? await owned("website_audits", wid, row.audit_id)
    : null;
  if (audit && (audit.status !== "completed" || !audit.result)) return null;
  const [business, brand, saved] = await Promise.all([
    owned("prospects", wid, row.prospect_id),
    db
      .from("agency_branding")
      .select("name,contact_email,booking_url")
      .eq("workspace_id", wid)
      .single()
      .then(required),
    row.audit_id
      ? db
          .from("redesign_projects")
          .select("content")
          .eq("workspace_id", wid)
          .eq("audit_id", row.audit_id)
          .maybeSingle()
          .then(checked)
      : null,
  ]);
  const content = pitchContent(
    row.options,
    business,
    brand,
    audit?.result ?? null,
    saved?.content,
  );
  await applyServiceTemplate(wid, row.options.template, content.parts);
  return required(
    await db.rpc("finish_quick_pitch", { wid, request_id: row.id, ...content }),
  ) as string;
}

export async function startQuickPitch(w: Workspace, raw: unknown) {
  const request = input.parse(raw);
  if (!request.website && !request.confirmedNewSite)
    throw new HttpError(
      400,
      "Check for an existing website and confirm the new-site pitch first.",
    );
  if (
    !request.website &&
    (request.options.template !== "New website development" ||
      request.maxCredits !== 0)
  )
    throw new HttpError(
      400,
      "Use a new website pitch for a business without a website.",
    );
  const pid =
    request.prospectId ||
    (await saveOpportunity(w, { opportunity: request.opportunity })).prospectId;
  if (!pid)
    throw new HttpError(
      409,
      "Add the saved business to your pipeline before creating a pitch.",
    );
  const response = await service().rpc("start_quick_pitch", {
    wid: w.id,
    request_id: request.id,
    pid,
    website: request.website,
    settings: request.options,
    max_credits: request.maxCredits,
  });
  if (response.error?.code === "PGRST202")
    throw new HttpError(
      503,
      "Apply the quick pitches database update to enable this workflow.",
    );
  if (
    [
      "Pitch request changed",
      "Prospect website changed",
      "Audit approval required",
    ].includes(response.error?.message ?? "")
  )
    throw new HttpError(
      409,
      "This lead or audit has changed. Refresh and review the pitch again.",
    );
  const row = required(response) as RequestRow;
  const proposalId = await finishPitch(row);
  return { id: row.id, proposalId, auditId: row.audit_id, prospectId: pid };
}

export async function retryQuickPitch(w: Workspace, raw: unknown) {
  const { id } = z.object({ id: uuid }).parse(raw);
  const row = await owned("quick_pitches", w.id, id);
  return { proposalId: await finishPitch(row) };
}

// Workers are allowed to draft only already-approved requests. Writing all three
// outputs is atomic, even when the scheduled recovery runs alongside an audit.
export async function finishWaitingPitches(auditId?: string) {
  let q = service()
    .from("quick_pitches")
    .select("*,website_audits!inner(status)")
    .is("proposal_id", null)
    .eq("website_audits.status", "completed");
  if (auditId) q = q.eq("audit_id", auditId);
  const result = await q.order("created_at").limit(8);
  if (["PGRST205", "42P01"].includes(result.error?.code ?? "")) return 0;
  let completed = 0;
  for (const row of checked(result) ?? []) {
    try {
      if (await finishPitch(row)) completed++;
    } catch {
      console.error(
        JSON.stringify({ event: "quick_pitch.draft_failed", request: row.id }),
      );
    }
  }
  return completed;
}

export async function pitchProgress(wid: string, request: string | null) {
  let q = service()
    .from("quick_pitches")
    .select(
      "id,prospect_id,proposal_id,audit_id,created_at,prospects(name),website_audits(status)",
    )
    .eq("workspace_id", wid);
  q = request ? q.eq("id", uuid.parse(request)) : q.is("proposal_id", null);
  const result = await q.order("created_at", { ascending: false }).limit(12);
  if (!request && ["PGRST205", "42P01"].includes(result.error?.code ?? ""))
    return [];
  const rows = checked(result);
  if (request && !rows?.length) throw new HttpError(404, "Pitch not found.");
  return rows;
}

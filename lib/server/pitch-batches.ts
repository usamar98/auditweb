import { after } from "next/server";
import {
  makeOutreach,
  makeProposal,
  makeRedesign,
} from "@/lib/intelligence/generate";
import { auditDetail, branding } from "./records";
import { checked, service } from "./session";
import { enrichProspectContacts } from "@/lib/research/profile";
import { screenPitchHomepage } from "./pitch-screen";

type Database = ReturnType<typeof service>;

async function prepareOne(db: Database) {
  const job = checked(await db.rpc("claim_pitch_screen"));
  if (!job) return false;
  const result = await screenPitchHomepage(job.url);
  checked(
    await db.rpc("finish_pitch_screen", {
      iid: job.id,
      ticket: job.screen_lease,
      score: result.score,
      evidence: result.evidence,
      failure: null,
    }),
  );
  return true;
}

async function draftOne(db: Database) {
  const job = checked(await db.rpc("claim_pitch_package"));
  if (!job) return false;
  const claim = { iid: job.id, ticket: job.lease };
  try {
    const [detail, brand, saved] = await Promise.all([
      auditDetail(job.workspace_id, job.audit_id),
      branding(job.workspace_id),
      db
        .from("redesign_projects")
        .select("content")
        .eq("workspace_id", job.workspace_id)
        .eq("audit_id", job.audit_id)
        .maybeSingle()
        .then(checked),
    ]);
    const input = {
      audit: detail.audit.result,
      businessName: detail.prospect.name,
      agencyName: brand.name || "Our agency",
    };
    const design =
      saved?.content ||
      makeRedesign({ ...input, industry: detail.prospect.industry });
    const proposal = makeProposal({
      ...input,
      redesign: design,
      currency: brand.currency,
      bookingUrl: brand.booking_url,
      contactEmail: brand.contact_email,
    });
    checked(
      await db.rpc("finish_pitch_package", {
        ...claim,
        design,
        doc: { title: proposal.title, currency: brand.currency || "USD" },
        parts: proposal.sections,
        message: makeOutreach({
          ...input,
          format: "Cold email",
          tone: "Professional",
        }),
        failure: null,
      }),
    );
  } catch {
    checked(
      await db.rpc("finish_pitch_package", {
        ...claim,
        design: null,
        doc: null,
        parts: null,
        message: null,
        failure:
          "Package generation could not finish. You can retry when automatic attempts finish.",
      }),
    );
  }
  return true;
}

async function enrichOne(db: Database) {
  const enrichment = checked(await db.rpc("claim_batch_enrichment"));
  if (!enrichment) return false;
  let state = "done";
  try {
    await enrichProspectContacts(
      enrichment.workspace_id,
      enrichment.plan,
      enrichment.prospect_id,
      24,
    );
  } catch {
    state = "failed";
  }
  checked(
    await db
      .from("pitch_batch_items")
      .update({ enrichment: state, enrich_lease: null, enrich_until: null })
      .eq("workspace_id", enrichment.workspace_id)
      .eq("id", enrichment.id)
      .eq("enrichment", "running")
      .gt("enrich_until", new Date().toISOString())
      .eq("enrich_lease", enrichment.enrich_lease),
  );
  return true;
}

export async function runPitchPackages(maximum = 4) {
  const db = service();
  const deadline = Date.now() + 45000;
  const totals = { screened: 0, processed: 0, contactsChecked: 0 };
  const stages = [
    ["screened", prepareOne],
    ["processed", draftOne],
    ["contactsChecked", enrichOne],
  ] as const;
  let remaining = maximum;
  while (remaining > 0 && Date.now() < deadline) {
    let idle = true;
    for (const [metric, process] of stages) {
      if (remaining <= 0 || Date.now() >= deadline) break;
      if (await process(db)) {
        totals[metric]++;
        remaining--;
        idle = false;
      }
    }
    if (idle) break;
  }
  return totals;
}

export function schedulePitchPackages() {
  after(async () => {
    try {
      await runPitchPackages();
    } catch {
      console.error(JSON.stringify({ event: "pitch_batch.dispatch_failed" }));
    }
  });
}

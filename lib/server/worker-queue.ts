import { z } from "zod";
import { finishWaitingPitches } from "./quick-pitches";
import { HttpError, uuid } from "./http";
import { checked, service } from "./session";
import type { AuditJob } from "@/worker/analyze";
const scalar = z.record(z.string(), z.unknown());
const report = z
  .object({
    version: z.string(),
    url: z.string(),
    observedAt: z.string(),
    raw: scalar,
    findings: z
      .array(
        z
          .object({ id: z.string(), title: z.string(), evidence: z.string() })
          .passthrough(),
      )
      .max(200),
    technologies: z.array(scalar).max(100),
    advertising: scalar,
    score: z
      .object({ total: z.number().int().min(0).max(100), version: z.string() })
      .passthrough(),
    recommendations: scalar,
    usage: z
      .array(
        z.object({
          provider: z.string(),
          operation: z.string(),
          units: z.number().nonnegative(),
        }),
      )
      .max(100),
    limitations: z.array(z.string()).max(100),
  })
  .passthrough();
export async function claimAudit(): Promise<AuditJob | null> {
  return checked(await service().rpc("claim_audit")) as AuditJob | null;
}
export async function deliverAudit(action: string, raw: unknown) {
  const db = service();
  const { id, lease } = z.object({ id: uuid, lease: uuid }).parse(raw);
  if (action === "fail") {
    const { error } = z.object({ error: z.string().max(1000) }).parse(raw);
    if (
      !checked(
        await db.rpc("fail_audit", { jid: id, ticket: lease, reason: error }),
      )
    )
      throw new HttpError(409, "Lease has expired.");
  } else if (action === "complete") {
    const { result, screenshot } = z
      .object({
        result: report,
        screenshot: z.string().max(1_400_000).nullish(),
      })
      .parse(raw);
    const job = checked(
      await db
        .from("background_jobs")
        .select("workspace_id,audit_id")
        .eq("id", id)
        .eq("lease", lease)
        .eq("status", "running")
        .maybeSingle(),
    );
    if (!job) throw new HttpError(409, "Lease has expired.");
    let path = null;
    if (screenshot && job.workspace_id) {
      const bytes = Buffer.from(screenshot, "base64");
      if (bytes.length > 1048576 || bytes[0] !== 255 || bytes[1] !== 216)
        throw new HttpError(400, "Invalid screenshot.");
      path = job.workspace_id + "/" + job.audit_id + "-" + lease + ".jpg";
      checked(
        await db.storage
          .from("pitchaudit-media")
          .upload(path, bytes, { upsert: true, contentType: "image/jpeg" }),
      );
    }
    if (
      !checked(
        await db.rpc("complete_audit", {
          jid: id,
          ticket: lease,
          report: result,
          screenshot: path,
        }),
      )
    )
      throw new HttpError(409, "Lease has expired.");
    // Draft failures must never undo or retry a completed, charged audit.
    if (job.workspace_id)
      await finishWaitingPitches(job.audit_id).catch(() => {
        console.error(JSON.stringify({ event: "quick_pitch.dispatch_failed" }));
      });
  } else throw new HttpError(404, "Unknown worker action.");
}

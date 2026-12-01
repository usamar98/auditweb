import { after } from "next/server";
import { claimAudit, deliverAudit } from "./worker-queue";
import { analyzeHosted } from "@/worker/hosted";
import { HttpError } from "./http";

export async function runOneAudit() {
  if (!process.env.VERCEL_SANDBOX_SNAPSHOT_ID)
    throw new HttpError(
      503,
      "Prepare the hosted audit snapshot before dispatching jobs.",
    );
  const job = await claimAudit();
  if (!job) return { processed: 0 };
  let output;
  try {
    output = await analyzeHosted(job);
  } catch (error) {
    await deliverAudit("fail", {
      id: job.id,
      lease: job.lease,
      error:
        error instanceof Error
          ? error.message.slice(0, 300)
          : "Hosted analysis failed.",
    });
    return { processed: 1, status: "failed" };
  }
  // A failed commit leaves the existing lease intact for durable recovery.
  await deliverAudit("complete", { id: job.id, lease: job.lease, ...output });
  return { processed: 1, status: "completed" };
}
export function scheduleAuditWork() {
  if (!process.env.VERCEL_SANDBOX_SNAPSHOT_ID) return;
  after(async () => {
    try {
      await runOneAudit();
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "audit.dispatch_error",
          type: error instanceof Error ? error.name : "Unknown",
        }),
      );
    }
  });
}

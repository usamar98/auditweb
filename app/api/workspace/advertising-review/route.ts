import { z } from "zod";
import { compareAdCopy } from "@/lib/ad-relevance";
import {
  body,
  handle,
  HttpError,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import {
  checked,
  limit,
  requireWorkspace,
  service,
} from "@/lib/server/session";
import type { AuditResult } from "@/lib/intelligence/types";

export async function POST(req: Request) {
  return handle(async () => {
    sameOrigin(req);
    const workspace = await requireWorkspace();
    const { prospectId, adCopy } = z
      .object({ prospectId: uuid, adCopy: z.string().trim().min(3).max(3000) })
      .parse(await body(req, 14000));
    await limit("ad-review:" + workspace.id, 30, 60);
    const db = service();
    const audit = checked(
      await db
        .from("website_audits")
        .select("url,result")
        .eq("workspace_id", workspace.id)
        .eq("prospect_id", prospectId)
        .eq("status", "completed")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    if (!audit?.result)
      throw new HttpError(
        404,
        "Complete a website audit for this prospect first.",
      );
    const result = audit.result as AuditResult;
    const review = compareAdCopy(adCopy, result.raw);
    if (!review.matched.length && !review.absent.length)
      throw new HttpError(
        400,
        "Enter ad copy containing a service or offer to compare.",
      );
    checked(
      await db
        .from("business_evidence")
        .insert({
          workspace_id: workspace.id,
          prospect_id: prospectId,
          source: audit.url,
          evidence:
            review.summary +
            " Matched terms: " +
            (review.matched.join(", ") || "none") +
            ". Unmatched terms: " +
            (review.absent.join(", ") || "none") +
            ".",
          observed_at: result.observedAt,
        }),
    );
    return ok({ ...review, pageUrl: audit.url, observedAt: result.observedAt });
  });
}

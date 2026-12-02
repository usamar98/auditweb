import { z } from "zod";
import {
  body,
  handle,
  HttpError,
  ok,
  sameOrigin,
  uuid,
  urlField,
} from "@/lib/server/http";
import {
  checked,
  limit,
  requireWorkspace,
  service,
} from "@/lib/server/session";
import { owned } from "@/lib/server/records";
import { manualAdPage } from "@/lib/agency/ad-review";
const input = z.object({
  prospectId: uuid,
  source: urlField,
  landingUrl: urlField,
  copy: z.string().trim().min(3).max(3000),
  landingText: z.string().trim().max(16000).optional(),
  confirmed: z.boolean(),
});
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace(),
      data = input.parse(await body(req, 30000)),
      db = service();
    await limit("ad-import:" + w.id, 30, 60);
    await owned("prospects", w.id, data.prospectId);
    const row = checked(
      await db
        .from("website_audits")
        .select("result")
        .eq("workspace_id", w.id)
        .eq("prospect_id", data.prospectId)
        .eq("url", data.landingUrl)
        .eq("status", "completed")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    let report;
    try {
      report = manualAdPage.compare(data, row?.result ?? null);
    } catch {
      throw new HttpError(
        400,
        "Provide landing page text, or enter the exact URL of a completed audit.",
      );
    }
    checked(
      await db.rpc("record_ad_evidence", {
        wid: w.id,
        pid: data.prospectId,
        link: data.source,
        note: (
          "Landing page: " +
          data.landingUrl +
          "\n" +
          report.basis +
          ". " +
          report.summary +
          "\n" +
          report.signals.map((s) => s.label + ": " + s.value).join("\n")
        ).slice(0, 2900),
        verified: data.confirmed,
      }),
    );
    return ok(report);
  });

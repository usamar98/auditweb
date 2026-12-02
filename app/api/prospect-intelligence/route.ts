import { z } from "zod";
import { handle, ok } from "@/lib/server/http";
import {
  limit,
  requireWorkspace,
  required,
  service,
} from "@/lib/server/session";
import type { ProspectSignals } from "@/components/workspace/types";

type AuditSignals = {
  technology: Array<{ name: string }> | null;
  findings: Array<{ category: string; service: string }> | null;
  advertising: string | null;
  advertisingObservedAt: string | null;
  performance: number | null;
};

export const GET = (request: Request) =>
  handle(async () => {
    const workspace = await requireWorkspace();
    const input = new URL(request.url).searchParams.get("ids");
    if (!input) return ok({});
    const ids = z
      .array(z.uuid())
      .min(1)
      .max(100)
      .parse([...new Set(input.split(","))]);
    await limit("prospect-intelligence:" + workspace.id, 100, 60);
    // A per-parent embedded limit selects the latest completed audit for each prospect.
    const query = service()
      .from("prospects")
      .select(
        "id,website_audits(technology:result->technologies,findings:result->findings,advertising:result->advertising->>status,advertisingObservedAt:result->advertising->>observedAt,performance:result->raw->performance->mobile->score)",
      )
      .eq("workspace_id", workspace.id)
      .in("id", ids)
      .eq("website_audits.workspace_id", workspace.id)
      .eq("website_audits.status", "completed")
      .order("created_at", {
        referencedTable: "website_audits",
        ascending: false,
      })
      .limit(1, { referencedTable: "website_audits" })
      .returns<Array<{ id: string; website_audits: AuditSignals[] }>>();
    const rows = required(await query);
    const result: Record<string, ProspectSignals> = {};
    for (const row of rows) {
      const audit = row.website_audits[0];
      if (!audit) continue;
      result[row.id] = {
        technology: (audit.technology || []).map((t) => t.name),
        category: [...new Set((audit.findings || []).map((f) => f.category))],
        service: [...new Set((audit.findings || []).map((f) => f.service))],
        advertising: audit.advertising,
        advertisingObservedAt: audit.advertisingObservedAt,
        performance: audit.performance,
      };
    }
    return ok(result);
  });

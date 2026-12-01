import { handle, machine, ok } from "@/lib/server/http";
import { runOneAudit } from "@/lib/server/audit-dispatch";
export const runtime = "nodejs";
export const maxDuration = 240;
export const dynamic = "force-dynamic";
export const GET = (request: Request) =>
  handle(async () => {
    machine(request, "CRON_SECRET");
    return ok(await runOneAudit());
  });

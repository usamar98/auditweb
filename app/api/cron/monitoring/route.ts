import { handle, machine, ok } from "@/lib/server/http";
import { checked, service } from "@/lib/server/session";
import { scheduleAuditWork } from "@/lib/server/audit-dispatch";
import { refreshDiscoveryMarkets } from "@/lib/server/discovery-markets";
export const maxDuration = 240;
export const GET = (req: Request) =>
  handle(async () => {
    machine(req, "CRON_SECRET");
    const queued = checked(await service().rpc("schedule_monitors"));
    if (queued > 0) scheduleAuditWork();
    const marketsChecked = await refreshDiscoveryMarkets();
    const reminders=checked(await service().rpc("dispatch_research_reminders",{wid:null}));
    return ok({ queued, marketsChecked,reminders });
  });

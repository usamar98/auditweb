import { handle, machine, ok } from "@/lib/server/http";
import { syncRadar } from "@/lib/server/radar-sync";
export const runtime = "nodejs";
export const maxDuration = 240;
export const GET = (req: Request) =>
  handle(async () => {
    machine(req, "CRON_SECRET");
    return ok(await syncRadar());
  });

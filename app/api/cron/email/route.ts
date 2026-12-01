import { handle, machine, ok } from "@/lib/server/http";
import { checked, service } from "@/lib/server/session";
import { deliverEngagementEmail } from "@/lib/server/engagement-email";
export async function GET(req: Request) {
  return handle(async () => {
    machine(req, "CRON_SECRET");
    const rows =
      checked(
        await service()
          .from("engagement_email_delivery")
          .select("id,workspace_id,proposal_id,event")
          .is("delivered_at", null)
          .gt("created_at", new Date(Date.now() - 23 * 3600_000).toISOString())
          .order("created_at")
          .limit(20),
      ) || [];
    let delivered = 0;
    for (const row of rows) {
      if (await deliverEngagementEmail(row)) delivered++;
    }
    return ok({ pending: rows.length, delivered });
  });
}

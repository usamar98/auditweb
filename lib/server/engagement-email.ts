import { appUrl } from "./http";
import { checked, service } from "./session";

type Pending = {
  id: string;
  workspace_id: string;
  proposal_id: string;
  event: string;
};
export async function queueEngagementEmail(
  workspaceId: string,
  proposalId: string,
  event: string,
) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return null;
  return checked(
    await service()
      .from("engagement_email_delivery")
      .upsert(
        { workspace_id: workspaceId, proposal_id: proposalId, event },
        {
          onConflict: "workspace_id,proposal_id,event,day",
          ignoreDuplicates: true,
        },
      )
      .select("id,workspace_id,proposal_id,event")
      .maybeSingle(),
  ) as Pending | null;
}
export async function deliverEngagementEmail(message: Pending) {
  const db = service(),
    apiKey = process.env.RESEND_API_KEY,
    from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return false;
  const workspace = checked(
    await db
      .from("workspaces")
      .select("owner_id,preferences")
      .eq("id", message.workspace_id)
      .single(),
  );
  if (!workspace?.preferences?.notifyEngagementEmail) return false;
  const { data, error } = await db.auth.admin.getUserById(workspace.owner_id);
  if (error || !data.user?.email_confirmed_at || !data.user.email) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey,
      "Idempotency-Key": message.id,
    },
    body: JSON.stringify({
      from,
      to: [data.user.email],
      subject: "Activity on your SiteToPitch proposal",
      text:
        "An anonymous visitor selected the " +
        message.event +
        " link on your shared proposal. Review activity in your workspace: " +
        appUrl() +
        "/dashboard/proposals/" +
        message.proposal_id,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return false;
  checked(
    await db
      .from("engagement_email_delivery")
      .update({ delivered_at: new Date().toISOString() })
      .eq("id", message.id),
  );
  return true;
}

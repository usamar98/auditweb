import { z } from "zod";
import {after} from "next/server";
import {queueEngagementEmail,deliverEngagementEmail} from "@/lib/server/engagement-email";
import { body, handle, networkKey, ok, sameOrigin } from "@/lib/server/http";
import { required, checked, limit, service } from "@/lib/server/session";
import { proposalDetail, shareRecord } from "@/lib/server/records";
import { readOffer } from "@/lib/sales/terms-server";
type Context = { params: Promise<{ token: string }> };
export const GET = (_r: Request, c: Context) =>
  handle(async () => {
    const {token}=await c.params;
    const link = await shareRecord(token);
    const detail=await proposalDetail(link.workspace_id,link.proposal_id,true);
    const offer=detail.proposal.acceptsResponse ? await readOffer(link.workspace_id,link.proposal_id,token) : null;
    return ok({...detail,offer});
  });
export const POST = (req: Request, c: Context) =>
  handle(async () => {
    sameOrigin(req);
    const link = await shareRecord((await c.params).token);
    const value = z
      .object({
        event: z.enum(["opened", "viewed", "section", "meeting", "contact", "redesign_opened", "pricing_viewed", "video_played"]),
        section: z.string().max(120).optional(),
      })
      .parse(await body(req, 2048));
    await limit("engage:" + link.proposal_id + ":" + networkKey(req), 60, 3600);
    checked(
      await service()
        .from("proposal_events")
        .insert({ ...link, ...value }),
    );
    if (value.event === "meeting" || value.event === "contact") {
      const w = required(
        await service()
          .from("workspaces")
          .select("preferences")
          .eq("id", link.workspace_id)
          .single(),
      );
      if (w.preferences?.notifyEngagement)
        checked(
          await service()
            .from("notifications")
            .insert({
              workspace_id: link.workspace_id,
              title: "Proposal contact action",
              body:
                "A visitor selected the " +
                value.event +
                " link on a shared proposal.",
            }),
        );
      if(w.preferences?.notifyEngagementEmail){
        const message=await queueEngagementEmail(link.workspace_id,link.proposal_id,value.event);
        if(message)after(async()=>{await deliverEngagementEmail(message);});
      }
    }
    return ok({ recorded: true });
  });

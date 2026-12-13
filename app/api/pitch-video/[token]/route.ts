import { handle, HttpError, networkKey, ok } from "@/lib/server/http";
import { checked, limit, service } from "@/lib/server/session";
import { shareRecord } from "@/lib/server/records";
import { signedClip } from "@/lib/server/pitch-video";
export const GET = (
  req: Request,
  ctx: { params: Promise<{ token: string }> },
) =>
  handle(async () => {
    const { token } = await ctx.params,
      { workspace_id: wid, proposal_id: pid } = await shareRecord(token),
      db = service();
    await limit("proposal-video:" + pid + ":" + networkKey(req), 40, 600);
    const visible = checked(
      await db
        .from("proposal_sections")
        .select("key")
        .eq("workspace_id", wid)
        .eq("proposal_id", pid)
        .eq("enabled", true)
        .eq("key", "video")
        .limit(1)
        .maybeSingle(),
    );
    if (!visible) throw new HttpError(404, "Video not shared.");
    const proposal = checked(
      await db
        .from("proposals")
        .select("audit_id")
        .eq("id", pid)
        .eq("workspace_id", wid)
        .eq("status", "published")
        .maybeSingle(),
    );
    if (!proposal?.audit_id) throw new HttpError(404, "Video not shared.");
    const clip = checked(
      await db
        .from("pitch_clips")
        .select("asset,fingerprint")
        .eq("audit_id", proposal.audit_id)
        .eq("workspace_id", wid)
        .maybeSingle(),
    );
    if (!clip?.asset)
      throw new HttpError(
        404,
        "No video has been published for this proposal.",
      );
    return ok({
      url: await signedClip(clip.asset),
      narrated: clip.fingerprint?.endsWith("-voice") ?? false,
    });
  });

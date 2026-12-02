import { z } from "zod";
import {
  body,
  handle,
  hashToken,
  newToken,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import { getPublishedDelivery } from "@/lib/server/proposal-delivery";
import {
  sendTelegramProposal,
  telegramConfig,
  telegramResult,
} from "@/lib/server/proposal-telegram";
import { limit, requireWorkspace, service } from "@/lib/server/session";

const input = z
  .object({
    action: z.enum(["status", "invite", "send"]),
    proposalId: uuid,
    shareToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  })
  .strict();
const deliveryStep = z.object({
  status: z.enum([
    "unlinked",
    "pending",
    "linked",
    "sending",
    "accepted",
    "uncertain",
    "failed",
  ]),
  expiresAt: z.string().optional(),
  recipientName: z.string().optional(),
  issued: z.boolean().optional(),
  attempt: uuid.optional(),
  chatId: z.string().optional(),
});

export const runtime = "nodejs";
export function POST(request: Request) {
  return handle(async () => {
    sameOrigin(request);
    const { id: wid } = await requireWorkspace();
    const { action, proposalId, shareToken } = input.parse(
      await body(request, 2048),
    );
    const config = telegramConfig();
    if (!config) return ok({ status: "unconfigured" });
    await limit(
      "proposal-telegram:" + action + ":" + wid,
      action === "status" ? 120 : 30,
      action === "status" ? 60 : 3600,
    );
    const proposal =
      action === "send"
        ? await getPublishedDelivery(wid, proposalId, shareToken)
        : undefined;
    const db = service();
    const shareHash = hashToken(shareToken);
    const invite = action === "invite" ? newToken() : undefined;
    const step = deliveryStep.parse(
      telegramResult(
        await db.rpc("proposal_telegram_step", {
          wid,
          pid: proposalId,
          share_digest: shareHash,
          operation: action,
          invite_digest: invite ? hashToken(invite) : null,
        }),
      ),
    );
    const { status, recipientName, expiresAt } = step;
    if (step.issued && invite)
      return ok({
        status,
        expiresAt,
        inviteUrl: "https://t.me/" + config.username + "?start=" + invite,
      });
    if (!step.attempt || !step.chatId || !proposal)
      return ok({ status, recipientName, expiresAt });

    const outcome = await sendTelegramProposal(
      config.token,
      step.chatId,
      proposal,
    );
    const disconnected = outcome === "unlinked";
    const saved = await db
      .from("proposal_telegram_delivery")
      .update({
        state: outcome,
        ...(disconnected ? { chat_id: null, recipient_name: null } : {}),
      })
      .eq("proposal_id", proposalId)
      .eq("share_hash", shareHash)
      .eq("attempt_id", step.attempt)
      .eq("state", "sending")
      .select("state,recipient_name")
      .maybeSingle();
    if (saved.error || !saved.data) return ok({ status: "uncertain" });
    return ok({
      status: saved.data.state,
      recipientName: saved.data.recipient_name || undefined,
    });
  });
}

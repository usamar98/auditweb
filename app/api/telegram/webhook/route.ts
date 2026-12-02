import { body, handle, HttpError } from "@/lib/server/http";
import {
  telegramConfig,
  telegramEvent,
  telegramResult,
  verifyTelegramSecret,
} from "@/lib/server/proposal-telegram";
import { service } from "@/lib/server/session";

export const runtime = "nodejs";
export function POST(request: Request) {
  return handle(async () => {
    const config = telegramConfig();
    if (!config) throw new HttpError(503, "Telegram needs configuration.");
    if (
      !verifyTelegramSecret(
        request.headers.get("X-Telegram-Bot-Api-Secret-Token"),
        config.secret,
      )
    )
      throw new HttpError(403, "Access denied.");
    const update = telegramEvent(
      await body(request, 256 * 1024),
      config.username,
      config.token.split(":")[0],
    );
    if (update) {
      const args = {
        attendee: update.chat,
        event_time: new Date(update.date * 1000).toISOString(),
        event_id: update.eventId,
      };
      if (update.action === "connect") {
        const connected = telegramResult(
          await service().rpc("connect_proposal_telegram", {
            ...args,
            invite_digest: update.digest,
            display_name: update.name,
          }),
        );
        if (connected)
          return Response.json({
            method: "sendMessage",
            chat_id: update.chat,
            text: "Connected. The sender can now send this proposal here. Use /stop to disconnect.",
          });
      } else {
        telegramResult(
          await service().rpc("disconnect_proposal_telegram", args),
        );
      }
    }
    return new Response(null, { status: 200 });
  });
}

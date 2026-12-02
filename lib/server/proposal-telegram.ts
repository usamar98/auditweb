import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { hashToken, HttpError } from "./http";
import { checked } from "./session";

export function telegramConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const username = process.env.TELEGRAM_BOT_USERNAME?.trim();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (
    !token ||
    !/^\d+:[\w-]+$/.test(token) ||
    !username ||
    !/^[a-z0-9_]{2,29}bot$/i.test(username) ||
    !secret ||
    !/^[\w-]{32,256}$/.test(secret)
  )
    return null;
  return { token, username, secret };
}

export function verifyTelegramSecret(actual: string | null, expected: string) {
  return (
    !!actual &&
    timingSafeEqual(
      Buffer.from(hashToken(actual)),
      Buffer.from(hashToken(expected)),
    )
  );
}

export function telegramResult<T>(result: {
  data: T;
  error: { message: string; code?: string } | null;
}) {
  if (
    ["PGRST202", "PGRST205", "42P01", "42883"].includes(
      result.error?.code || "",
    )
  )
    throw new HttpError(
      503,
      "Apply the proposal delivery database update to enable Telegram.",
    );
  return checked(result);
}

const id = z.number().int().positive();
const privateChat = z.object({ type: z.literal("private"), id });
const user = z.object({
  is_bot: z.literal(false),
  id,
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
});
const message = z.object({
  date: id,
  chat: privateChat,
  from: user,
  text: z.string(),
  forward_origin: z.never().optional(),
  via_bot: z.never().optional(),
  sender_chat: z.never().optional(),
});
const member = z.object({
  date: id,
  chat: privateChat,
  new_chat_member: z.object({
    status: z.enum(["kicked", "left"]),
    user: z.object({ is_bot: z.literal(true), id }),
  }),
});
const update = z.object({
  update_id: z.number().int().nonnegative(),
  message: z.unknown().optional(),
  my_chat_member: z.unknown().optional(),
});

export function telegramEvent(input: unknown, username: string, botId: string) {
  const parsed = update.safeParse(input);
  if (!parsed.success) return null;
  const eventId = parsed.data.update_id;
  const change = member.safeParse(parsed.data.my_chat_member);
  if (change.success && String(change.data.new_chat_member.user.id) === botId) {
    return {
      action: "stop" as const,
      chat: change.data.chat.id,
      date: change.data.date,
      eventId,
    };
  }
  const direct = message.safeParse(parsed.data.message);
  if (!direct.success || direct.data.from.id !== direct.data.chat.id)
    return null;
  const { chat, from, date, text } = direct.data;
  const match = /^\/(start|stop)(?:@(\w+))?(?: ([A-Za-z0-9_-]{43}))?$/.exec(
    text,
  );
  if (!match || (match[2] && match[2].toLowerCase() !== username.toLowerCase()))
    return null;
  if (match[1] === "stop" && !match[3])
    return { action: "stop" as const, chat: chat.id, date, eventId };
  if (match[1] !== "start" || !match[3]) return null;
  const name = [
    from.first_name,
    from.last_name,
    from.username && "@" + from.username,
  ]
    .filter(Boolean)
    .join(" ");
  return {
    action: "connect" as const,
    chat: chat.id,
    date,
    eventId,
    name,
    digest: hashToken(match[3]),
  };
}

type ProposalMessage = { title: string; agencyName: string; url: string };
export async function sendTelegramProposal(
  token: string,
  chatId: string,
  proposal: ProposalMessage,
  fetcher = fetch,
) {
  try {
    const response = await fetcher(
      "https://api.telegram.org/bot" + token + "/sendMessage",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: [
            proposal.agencyName.slice(0, 300),
            proposal.title.slice(0, 500),
            proposal.url,
          ].join("\n"),
          link_preview_options: { is_disabled: true },
        }),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      },
    );
    const result = await response.json();
    if (
      response.ok &&
      result?.ok === true &&
      Number.isSafeInteger(result.result?.message_id)
    )
      return "accepted";
    if (
      result?.ok === false &&
      result.error_code === response.status &&
      response.status >= 400 &&
      response.status < 500 &&
      response.status !== 408
    ) {
      if (
        response.status === 403 ||
        (response.status === 400 &&
          /chat not found/i.test(String(result.description)))
      )
        return "unlinked";
      return "failed";
    }
  } catch {
    // Telegram may already have accepted the message when the response is lost.
  }
  return "uncertain";
}

import { z } from "zod";
import {
  handle,
  ok,
  body,
  sameOrigin,
  networkKey,
  HttpError,
} from "@/lib/server/http";
import { limit } from "@/lib/server/session";
export async function POST(req: Request) {
  return handle(async () => {
    sameOrigin(req);
    const { email, message } = z
      .object({
        email: z.email().max(254),
        message: z.string().trim().min(10).max(3000),
      })
      .parse(await body(req, 6000));
    if (
      !process.env.RESEND_API_KEY ||
      !process.env.EMAIL_FROM ||
      !process.env.CONTACT_INBOX
    )
      throw new HttpError(
        503,
        "Contact delivery is awaiting email configuration.",
      );
    await limit("contact:" + networkKey(req), 3, 3600);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [process.env.CONTACT_INBOX],
        reply_to: email,
        subject: "SiteToPitch contact request",
        text: message,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new HttpError(
        502,
        "The email provider could not deliver this message.",
      );
    return ok({ sent: true });
  });
}

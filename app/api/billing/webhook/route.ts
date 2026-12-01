import { handle, HttpError, ok, readText } from "@/lib/server/http";
import {
  processEvent,
  stripeClient,
  verifyWebhook,
} from "@/lib/server/billing";
export const POST = (r: Request) =>
  handle(async () => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET,
      signature = r.headers.get("stripe-signature");
    if (!secret)
      throw new HttpError(503, "Webhook endpoint needs configuration.");
    if (!signature) throw new HttpError(400, "Missing Stripe signature.");
    const stripe = stripeClient(),
      event = verifyWebhook(
        stripe,
        await readText(r, 1024 * 1024),
        signature,
        secret,
      );
    await processEvent(stripe, event);
    return ok({ received: true });
  });

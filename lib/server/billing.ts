import Stripe from "stripe";
import { z } from "zod";
import {
  getActiveOffer,
  OFFERS,
  LIFETIME_ENDS_AT_MS,
  type OfferId,
} from "../pricing";
import { appUrl, HttpError } from "./http";
import { required, checked, service, type Workspace } from "./session";
export { processEvent } from "./stripe-events";

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (
    !key ||
    (!key.startsWith("sk_test_") && process.env.STRIPE_LIVE_ENABLED !== "true")
  )
    throw new HttpError(
      503,
      "Billing requires a configured Stripe test account.",
    );
  return new Stripe(key, { maxNetworkRetries: 2, timeout: 10000 });
}
export const checkoutSchema = z
  .object({ offer: z.enum(["lifetime", "monthly"]) })
  .strict();

export function checkAvailableOffer(offer: OfferId, now = Date.now()) {
  if (getActiveOffer(now).id !== offer)
    throw new HttpError(
      409,
      "This offer is no longer available. Refresh billing to see the current price.",
    );
}
export function verifyOfferPrice(offer: OfferId, price: Stripe.Price) {
  const catalog = OFFERS[offer];
  if (
    !price.active ||
    price.currency !== "usd" ||
    price.unit_amount !== catalog.amountCents ||
    price.billing_scheme !== "per_unit" ||
    (offer === "monthly"
      ? price.recurring?.interval !== "month" ||
        price.recurring.interval_count !== 1 ||
        price.recurring.usage_type !== "licensed"
      : price.recurring !== null)
  )
    throw new HttpError(
      503,
      "Configured Stripe price does not match the advertised offer.",
    );
}

type Reservation = {
  nonce: string;
  price: string;
  expires: number;
  session: string | null;
};
export function checkoutParameters(
  offer: OfferId,
  price: string,
  wid: string,
  customer: string,
  expires: number,
  origin: string,
  now = Date.now(),
): Stripe.Checkout.SessionCreateParams {
  checkAvailableOffer(offer, now);
  const metadata = { workspace_id: wid, offer, price_id: price };
  const params: Stripe.Checkout.SessionCreateParams = {
    customer,
    mode: OFFERS[offer].mode,
    line_items: [{ price, quantity: 1 }],
    allowed_payment_method_types: ["card"],
    adaptive_pricing: { enabled: false },
    client_reference_id: wid,
    metadata,
    success_url: origin + "/dashboard/billing?checkout=returned",
    cancel_url: origin + "/dashboard/billing",
    expires_at: expires,
  };
  if (offer === "monthly") params.subscription_data = { metadata };
  else {
    // Stripe requires at least 30 minutes per session. Card authorization lets a buyer
    // start in the final minute while the signed completion timestamp decides capture.
    const reservedAt = expires * 1000 - 61 * 60_000;
    if (LIFETIME_ENDS_AT_MS - reservedAt > 31 * 60_000)
      params.expires_at = Math.min(expires, LIFETIME_ENDS_AT_MS / 1000);
    params.payment_intent_data = { capture_method: "manual", metadata };
  }
  return params;
}
export async function checkout(
  w: Workspace,
  { offer }: z.infer<typeof checkoutSchema>,
) {
  checkAvailableOffer(offer);
  const priceId =
    offer === "lifetime"
      ? process.env.STRIPE_PRICE_LIFETIME
      : process.env.STRIPE_PRICE_MONTHLY;
  if (!priceId)
    throw new HttpError(
      503,
      "The current Stripe price has not been configured.",
    );
  const stripe = stripeClient(),
    db = service();
  verifyOfferPrice(offer, await stripe.prices.retrieve(priceId));
  const reserve = async () =>
    checked(
      await db.rpc("reserve_offer_checkout", {
        wid: w.id,
        offer,
        price: priceId,
      }),
    ) as Reservation;
  let reservation = await reserve();
  if (reservation.session) {
    const prior = await stripe.checkout.sessions.retrieve(reservation.session);
    if (prior.status === "complete" && prior.metadata?.offer === offer) {
      if (offer === "lifetime")
        throw new HttpError(
          409,
          "Your checkout is being confirmed. Refresh the billing page shortly.",
        );
      const sid =
        typeof prior.subscription === "string"
          ? prior.subscription
          : prior.subscription?.id;
      const previous = sid ? await stripe.subscriptions.retrieve(sid) : null;
      if (
        !previous ||
        !["canceled", "incomplete_expired"].includes(previous.status)
      )
        throw new HttpError(
          409,
          "Your subscription is being confirmed. Refresh the billing page shortly.",
        );
    }
    if (
      prior.status === "open" &&
      prior.metadata?.offer === offer &&
      prior.metadata?.price_id === priceId
    ) {
      checkAvailableOffer(offer);
      return { url: prior.url };
    }
    if (prior.status === "open")
      await stripe.checkout.sessions.expire(prior.id);
    checked(
      await db
        .from("subscriptions")
        .update({ checkout_nonce: null, checkout_session: null })
        .eq("workspace_id", w.id)
        .eq("checkout_nonce", reservation.nonce),
    );
    reservation = await reserve();
  }
  if (reservation.price !== priceId)
    throw new HttpError(
      409,
      "Another checkout is being prepared. Try again shortly.",
    );
  const sub = required(
    await db
      .from("subscriptions")
      .select("customer_id")
      .eq("workspace_id", w.id)
      .single(),
  );
  let customer = sub.customer_id as string | null;
  if (!customer) {
    const c = await stripe.customers.create(
      { email: w.email, metadata: { workspace_id: w.id } },
      { idempotencyKey: "workspace-" + w.id },
    );
    customer = c.id;
    checked(
      await db
        .from("subscriptions")
        .update({ customer_id: customer })
        .eq("workspace_id", w.id),
    );
  }
  const params = checkoutParameters(
    offer,
    priceId,
    w.id,
    customer,
    Number(reservation.expires),
    appUrl(),
  );
  const session = await stripe.checkout.sessions.create(params, {
    idempotencyKey: "offer-checkout-" + reservation.nonce,
  });
  checked(
    await db
      .from("subscriptions")
      .update({ checkout_session: session.id })
      .eq("workspace_id", w.id)
      .eq("checkout_nonce", reservation.nonce),
  );
  checkAvailableOffer(offer);
  return { url: session.url };
}
export async function portal(w: Workspace) {
  const sub = required(
    await service()
      .from("subscriptions")
      .select("customer_id")
      .eq("workspace_id", w.id)
      .single(),
  );
  if (!sub.customer_id)
    throw new HttpError(
      409,
      "Complete a checkout before opening the billing portal.",
    );
  return {
    url: (
      await stripeClient().billingPortal.sessions.create({
        customer: sub.customer_id,
        return_url: appUrl() + "/dashboard/billing",
      })
    ).url,
  };
}
export function verifyWebhook(
  stripe: Stripe,
  payload: string,
  signature: string,
  secret: string,
) {
  try {
    return stripe.webhooks.constructEvent(payload, signature, secret);
  } catch {
    throw new HttpError(400, "Invalid Stripe signature.");
  }
}

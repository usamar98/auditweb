import Stripe from "stripe";
import { z } from "zod";
import { appUrl, HttpError } from "./http";
import { required, checked, service, type Workspace } from "./session";
export const CREDIT_PACK = 5;
const products = () => {
  return {
    professional: {
      month: process.env.STRIPE_PRICE_PRO_MONTH,
      year: process.env.STRIPE_PRICE_PRO_YEAR,
    },
    agency: {
      month: process.env.STRIPE_PRICE_AGENCY_MONTH,
      year: process.env.STRIPE_PRICE_AGENCY_YEAR,
    },
    credits: {
      month: process.env.STRIPE_PRICE_CREDITS,
      year: process.env.STRIPE_PRICE_CREDITS,
    },
  };
};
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
export const checkoutSchema = z.object({
  plan: z.enum(["professional", "agency", "credits"]),
  interval: z.enum(["month", "year"]).default("month"),
});
export async function checkout(
  w: Workspace,
  input: z.infer<typeof checkoutSchema>,
) {
  const stripe = stripeClient(),
    priceId = products()[input.plan][input.interval];
  if (!priceId) throw new HttpError(503, "This price has not been configured.");
  const price = await stripe.prices.retrieve(priceId),
    expected =
      input.plan === "credits"
        ? 4900
        : input.plan === "professional"
          ? input.interval === "year"
            ? 39900
            : 4900
          : input.interval === "year"
            ? 79900
            : 9900;
  if (
    !price.active ||
    price.currency !== "usd" ||
    price.unit_amount !== expected ||
    (input.plan === "credits"
      ? price.recurring !== null
      : price.recurring?.interval !== input.interval ||
        price.recurring?.interval_count !== 1)
  )
    throw new HttpError(
      503,
      "Configured Stripe price does not match the advertised package.",
    );
  const db = service(),
    sub = required(
      await db
        .from("subscriptions")
        .select("customer_id,subscription_id,status")
        .eq("workspace_id", w.id)
        .single(),
    );
  if (
    input.plan !== "credits" &&
    sub.subscription_id &&
    !["canceled", "incomplete_expired"].includes(sub.status)
  )
    throw new HttpError(
      409,
      "Use the billing portal to change your existing subscription.",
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
  const base = appUrl() + "/dashboard/billing",
    metadata = { workspace_id: w.id, plan: input.plan, price_id: price.id };
  const create: Stripe.Checkout.SessionCreateParams = {
    customer,
    mode: input.plan === "credits" ? "payment" : "subscription",
    line_items: [{ price: price.id, quantity: 1 }],
    client_reference_id: w.id,
    metadata,
    success_url: base + "?checkout=returned",
    cancel_url: base,
  };
  if (input.plan !== "credits") create.subscription_data = { metadata };
  else create.payment_intent_data = { metadata };
  if (input.plan !== "credits") {
    // The database serializes different plan choices made in concurrent browser tabs.
    let reservation = checked(
      await db.rpc("reserve_subscription_checkout", {
        wid: w.id,
        price: price.id,
      }),
    );
    if (reservation.session) {
      const previous = await stripe.checkout.sessions.retrieve(
        reservation.session,
      );
      if (previous.status === "complete")
        throw new HttpError(
          409,
          "Your payment is being confirmed. Refresh the billing page shortly.",
        );
      if (previous.status === "open" && price.id === reservation.price)
        return { url: previous.url };
      if (previous.status === "open")
        await stripe.checkout.sessions.expire(previous.id);
      checked(
        await db
          .from("subscriptions")
          .update({ checkout_nonce: null, checkout_session: null })
          .eq("workspace_id", w.id)
          .eq("checkout_nonce", reservation.nonce),
      );
      reservation = checked(
        await db.rpc("reserve_subscription_checkout", {
          wid: w.id,
          price: price.id,
        }),
      );
    }
    if (reservation.price !== price.id)
      throw new HttpError(
        409,
        "Another checkout is being prepared. Try again shortly.",
      );
    create.expires_at = Number(reservation.expires);
    const pending = await stripe.checkout.sessions.create(create, {
      idempotencyKey: "subscription-checkout-" + reservation.nonce,
    });
    checked(
      await db
        .from("subscriptions")
        .update({ checkout_session: pending.id })
        .eq("workspace_id", w.id)
        .eq("checkout_nonce", reservation.nonce),
    );
    return { url: pending.url };
  }
  const session = await stripe.checkout.sessions.create(create, {
    idempotencyKey:
      "checkout-" +
      w.id +
      "-" +
      price.id +
      "-" +
      Math.floor(Date.now() / 120000),
  });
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
const idOf = (obj: unknown) =>
  typeof obj === "string"
    ? obj
    : typeof obj === "object" && obj !== null && "id" in obj
      ? String(obj.id)
      : null;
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
export async function processEvent(stripe: Stripe, event: Stripe.Event) {
  const db = service();
  const object = event.data.object;
  const customer = "customer" in object ? idOf(object.customer) : null;
  if (!customer) return;
  const sub = checked(
    await db
      .from("subscriptions")
      .select("workspace_id,subscription_id")
      .eq("customer_id", customer)
      .maybeSingle(),
  );
  if (!sub) return;
  const doc: Record<string, unknown> = {};
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object;
    if (
      session.mode !== "payment" ||
      session.payment_status !== "paid" ||
      session.client_reference_id !== sub.workspace_id ||
      session.metadata?.plan !== "credits"
    )
      return;
    const lines = await stripe.checkout.sessions.listLineItems(session.id, {
      limit: 2,
    });
    if (
      lines.data.length !== 1 ||
      lines.data[0]?.price?.id !== products().credits.month ||
      lines.data[0].quantity !== 1 ||
      session.currency !== "usd" ||
      session.amount_total !== 4900
    )
      throw new HttpError(400, "Unrecognized credit checkout.");
    Object.assign(doc, {
      payment: idOf(session.payment_intent),
      amount: session.amount_total,
      currency: session.currency,
      kind: "credits",
      credits: CREDIT_PACK,
    });
  } else if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const latest = await stripe.subscriptions.retrieve(event.data.object.id);
    const item = latest.items.data[0],
      price = item?.price.id;
    const plan = Object.entries(products()).find(
      ([name, r]) =>
        name !== "credits" && price && Object.values(r).includes(price),
    )?.[0];
    if (!plan || latest.metadata.workspace_id !== sub.workspace_id) return;
    // Late cancellation of an older subscription must not revoke a replacement.
    if (
      sub.subscription_id &&
      sub.subscription_id !== latest.id &&
      latest.status === "canceled"
    )
      return;
    Object.assign(doc, {
      subscription_id: latest.id,
      plan_id: plan,
      status: latest.status,
      expires: item.current_period_end,
    });
  } else if (event.type === "invoice.paid") {
    const invoice = event.data.object;
    if (!invoice.id || invoice.amount_paid <= 0) return;
    const payments = await stripe.invoicePayments.list({
      invoice: invoice.id,
      status: "paid",
      limit: 1,
    });
    Object.assign(doc, {
      payment: idOf(payments.data[0]?.payment.payment_intent) || invoice.id,
      amount: invoice.amount_paid,
      currency: invoice.currency,
      kind: "subscription",
    });
  } else if (event.type === "invoice.payment_failed") {
    const sid = idOf(
      event.data.object.parent?.subscription_details?.subscription,
    );
    if (!sid || sid !== sub.subscription_id) return;
    const latest = await stripe.subscriptions.retrieve(sid),
      item = latest.items.data[0];
    const plan = Object.entries(products()).find(
      ([n, r]) => n !== "credits" && Object.values(r).includes(item?.price.id),
    )?.[0];
    if (!plan) return;
    Object.assign(doc, {
      subscription_id: sid,
      plan_id: plan,
      status: latest.status,
      expires: item.current_period_end,
    });
  } else if (event.type === "charge.refunded") {
    const charge = event.data.object,
      pi = idOf(charge.payment_intent);
    if (!pi) return;
    Object.assign(doc, { refund: pi, amount: charge.amount_refunded });
  } else return;
  checked(
    await db.rpc("process_payment", {
      eid: event.id,
      typ: event.type,
      event_at: event.created,
      wid: sub.workspace_id,
      doc,
    }),
  );
}

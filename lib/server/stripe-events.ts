import type Stripe from "stripe";
import { getActiveOffer, LIFETIME_ENDS_AT_MS, OFFERS } from "../pricing";
import { HttpError } from "./http";
import { checked, service } from "./session";

const idOf = (obj: unknown) =>
  typeof obj === "string"
    ? obj
    : obj && typeof obj === "object" && "id" in obj
      ? String(obj.id)
      : null;
type State = {
  lifetime: boolean;
  lifetimePurchasedAt: number | null;
  legacySalesEndedAt: number;
};
type Account = { workspace_id: string; subscription_id: string | null };
type Doc = Record<string, unknown>;

function legacyPlan(price: string) {
  if (
    [
      process.env.STRIPE_PRICE_PRO_MONTH,
      process.env.STRIPE_PRICE_PRO_YEAR,
    ].includes(price)
  )
    return "professional";
  if (
    [
      process.env.STRIPE_PRICE_AGENCY_MONTH,
      process.env.STRIPE_PRICE_AGENCY_YEAR,
    ].includes(price)
  )
    return "agency";
  return null;
}
export function subscriptionEligibility(
  sub: Stripe.Subscription,
  account: Account,
  state: State,
): "agency" | "professional" | "retired" | null {
  const item = sub.items.data[0],
    price = item?.price;
  if (!price || sub.metadata.workspace_id !== account.workspace_id) return null;
  let plan: "agency" | "professional" | null = null;
  if (sub.metadata.offer === "monthly") {
    if (
      price.id !== process.env.STRIPE_PRICE_MONTHLY ||
      price.currency !== "usd" ||
      price.unit_amount !== OFFERS.monthly.amountCents ||
      price.recurring?.interval !== "month" ||
      price.recurring.interval_count !== 1 ||
      sub.items.data.length !== 1 ||
      item.quantity !== 1 ||
      sub.created < LIFETIME_ENDS_AT_MS / 1000
    )
      return "retired";
    plan = "agency";
  } else {
    plan = legacyPlan(price.id);
    if (!plan) return null;
    if (
      sub.id !== account.subscription_id &&
      sub.created >= state.legacySalesEndedAt
    )
      return "retired";
  }
  if (
    state.lifetime &&
    state.lifetimePurchasedAt != null &&
    sub.created >= state.lifetimePurchasedAt
  )
    return "retired";
  return plan;
}
async function refund(stripe: Stripe, pi: string) {
  const intent = await stripe.paymentIntents.retrieve(pi, {
    expand: ["latest_charge"],
  });
  const charge = intent.latest_charge;
  if (
    intent.status === "succeeded" &&
    charge &&
    typeof charge !== "string" &&
    charge.amount_refunded < charge.amount
  )
    await stripe.refunds.create(
      { payment_intent: pi },
      { idempotencyKey: "pitchaudit-return-" + pi },
    );
}
async function endRenewal(stripe: Stripe, sid: string, purchasedAt: number) {
  const sub = await stripe.subscriptions.retrieve(sid);
  // A monthly checkout may settle first if delivery of a timely Lifetime event is delayed.
  if (sub.created >= purchasedAt && sub.metadata.offer === "monthly") {
    await cancelRetired(stripe, sub);
    const invoice = idOf(sub.latest_invoice);
    if (invoice) {
      const payments = await stripe.invoicePayments.list({
        invoice,
        status: "paid",
        limit: 1,
      });
      const pi = idOf(payments.data[0]?.payment.payment_intent);
      if (pi) await refund(stripe, pi);
    }
    return;
  }
  if (
    !["canceled", "incomplete_expired"].includes(sub.status) &&
    !sub.cancel_at_period_end
  )
    await stripe.subscriptions.update(
      sid,
      { cancel_at_period_end: true, proration_behavior: "none" },
      { idempotencyKey: "lifetime-stop-renewal-" + sid },
    );
}
async function cancelRetired(stripe: Stripe, sub: Stripe.Subscription) {
  if (!["canceled", "incomplete_expired"].includes(sub.status))
    await stripe.subscriptions.cancel(sub.id, {
      prorate: false,
      invoice_now: false,
    });
}

type LifetimeOutcome =
  { status: "canceled" } | { status: "captured"; pi: string; refunded: number };
export async function authorizeLifetime(
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  completedAt: number,
  alreadyOwned: boolean,
): Promise<LifetimeOutcome> {
  const pi = idOf(session.payment_intent);
  if (
    !pi ||
    !session.metadata?.price_id ||
    session.metadata.price_id !== process.env.STRIPE_PRICE_LIFETIME ||
    session.currency !== "usd" ||
    session.amount_total !== OFFERS.lifetime.amountCents
  )
    throw new HttpError(400, "Unrecognized Lifetime checkout.");
  const lines = await stripe.checkout.sessions.listLineItems(session.id, {
    limit: 2,
  });
  if (
    lines.data.length !== 1 ||
    lines.data[0].price?.id !== session.metadata.price_id ||
    lines.data[0].quantity !== 1
  )
    throw new HttpError(400, "Unrecognized Lifetime line items.");
  let intent = await stripe.paymentIntents.retrieve(pi, {
    expand: ["latest_charge"],
  });
  if (
    intent.currency !== "usd" ||
    intent.amount !== OFFERS.lifetime.amountCents ||
    idOf(intent.customer) !== idOf(session.customer) ||
    intent.metadata.workspace_id !== session.client_reference_id ||
    intent.metadata.offer !== "lifetime" ||
    intent.capture_method !== "manual"
  )
    throw new HttpError(400, "Payment does not match the authorized offer.");
  if (intent.status === "requires_capture") {
    if (getActiveOffer(completedAt * 1000).id !== "lifetime" || alreadyOwned) {
      await stripe.paymentIntents.cancel(
        pi,
        {},
        { idempotencyKey: "lifetime-release-" + pi },
      );
      return { status: "canceled" };
    }
    if (intent.amount_capturable !== OFFERS.lifetime.amountCents)
      throw new HttpError(
        409,
        "The full purchase amount has not been authorized.",
      );
    intent = await stripe.paymentIntents.capture(
      pi,
      {
        amount_to_capture: OFFERS.lifetime.amountCents,
        expand: ["latest_charge"],
      },
      { idempotencyKey: "lifetime-capture-" + pi },
    );
  }
  if (intent.status === "canceled") return { status: "canceled" };
  if (
    intent.status !== "succeeded" ||
    intent.amount_received !== OFFERS.lifetime.amountCents
  )
    throw new HttpError(503, "Payment capture is awaiting confirmation.");
  const charge = intent.latest_charge;
  return {
    status: "captured",
    pi,
    refunded: charge && typeof charge !== "string" ? charge.amount_refunded : 0,
  };
}

export async function processEvent(stripe: Stripe, event: Stripe.Event) {
  const db = service(),
    object = event.data.object;
  const customer = "customer" in object ? idOf(object.customer) : null;
  if (!customer) return;
  const account = checked(
    await db
      .from("subscriptions")
      .select("workspace_id,subscription_id")
      .eq("customer_id", customer)
      .maybeSingle(),
  ) as Account | null;
  if (!account) return;
  const wid = account.workspace_id;
  const state = checked(await db.rpc("billing_state", { wid })) as State;
  const record = async (doc: Doc) =>
    checked(
      await db.rpc("process_payment", {
        eid: event.id,
        typ: event.type,
        event_at: event.created,
        wid,
        doc,
      }),
    );
  const clear = async (id: string) =>
    checked(
      await db
        .from("subscriptions")
        .update({ checkout_session: null, checkout_nonce: null })
        .eq("workspace_id", wid)
        .eq("checkout_session", id),
    );

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object;
      if (
        s.mode !== "payment" ||
        s.client_reference_id !== wid ||
        s.metadata?.workspace_id !== wid
      )
        return;
      if (s.metadata.offer === "lifetime") {
        if (event.type !== "checkout.session.completed") return; // Only synchronous card authorization is offered.
        const receipt = await authorizeLifetime(
          stripe,
          s,
          event.created,
          state.lifetime,
        );
        if (receipt.status === "captured") {
          const result = checked(
            await db.rpc("fulfill_lifetime", {
              wid,
              eid: event.id,
              payment_id: receipt.pi,
              paid_at: event.created,
              returned: receipt.refunded,
            }),
          );
          if (result === "rejected") await refund(stripe, receipt.pi);
          if (result === "granted") {
            // A monthly webhook may have committed while this card was being captured.
            const current = checked(
              await db
                .from("subscriptions")
                .select("subscription_id")
                .eq("workspace_id", wid)
                .single(),
            );
            if (current?.subscription_id)
              await endRenewal(stripe, current.subscription_id, event.created);
          }
        }
        await clear(s.id);
      } else if (s.metadata.plan === "credits" && s.payment_status === "paid") {
        const pi = idOf(s.payment_intent),
          lines = await stripe.checkout.sessions.listLineItems(s.id, {
            limit: 2,
          });
        if (
          !pi ||
          !process.env.STRIPE_PRICE_CREDITS ||
          lines.data.length !== 1 ||
          lines.data[0].price?.id !== process.env.STRIPE_PRICE_CREDITS ||
          lines.data[0].quantity !== 1 ||
          s.currency !== "usd" ||
          s.amount_total !== 4900
        )
          throw new HttpError(400, "Unrecognized historical credit purchase.");
        const valid = event.created < state.legacySalesEndedAt;
        await record({
          payment: pi,
          amount: s.amount_total,
          currency: s.currency,
          kind: valid ? "credits" : "retired_credits",
          credits: valid ? 5 : 0,
        });
        if (!valid) await refund(stripe, pi);
      }
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "invoice.payment_failed": {
      const sid =
        event.type === "invoice.payment_failed"
          ? idOf(event.data.object.parent?.subscription_details?.subscription)
          : event.data.object.id;
      if (!sid) return;
      const latest = await stripe.subscriptions.retrieve(sid),
        plan = subscriptionEligibility(latest, account, state);
      if (!plan) return;
      if (plan === "retired") {
        await cancelRetired(stripe, latest);
        return;
      }
      if (
        account.subscription_id &&
        account.subscription_id !== sid &&
        latest.status === "canceled"
      )
        return;
      await record({
        subscription_id: sid,
        plan_id: plan,
        status: latest.status,
        expires: latest.items.data[0].current_period_end,
      });
      const effective = checked(
        await db.rpc("billing_state", { wid }),
      ) as State;
      if (effective.lifetime && effective.lifetimePurchasedAt != null)
        await endRenewal(stripe, sid, effective.lifetimePurchasedAt);
      return;
    }
    case "invoice.paid": {
      const invoice = event.data.object,
        sid = idOf(invoice.parent?.subscription_details?.subscription);
      if (!sid || !invoice.id || invoice.amount_paid <= 0) return;
      const sub = await stripe.subscriptions.retrieve(sid),
        plan = subscriptionEligibility(sub, account, state);
      if (!plan) return;
      const payments = await stripe.invoicePayments.list({
        invoice: invoice.id,
        status: "paid",
        limit: 1,
      });
      const pi = idOf(payments.data[0]?.payment.payment_intent);
      const overlappingRenewal =
        state.lifetime &&
        state.lifetimePurchasedAt != null &&
        invoice.created >= state.lifetimePurchasedAt &&
        invoice.billing_reason === "subscription_cycle";
      await record({
        payment: pi || invoice.id,
        amount: invoice.amount_paid,
        currency: invoice.currency,
        kind:
          plan === "retired" || overlappingRenewal
            ? "retired_subscription"
            : "subscription",
      });
      if (plan === "retired") await cancelRetired(stripe, sub);
      if ((plan === "retired" || overlappingRenewal) && pi)
        await refund(stripe, pi);
      return;
    }
    case "charge.refunded": {
      const charge = event.data.object,
        pi = idOf(charge.payment_intent);
      if (pi) await record({ refund: pi, amount: charge.amount_refunded });
      return;
    }
  }
}

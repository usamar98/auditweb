import { test } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import {
  formatOfferPrice,
  getActiveOffer,
  LIFETIME_ENDS_AT_MS,
  OFFERS,
} from "../lib/pricing";
import {
  checkoutSchema,
  checkoutParameters,
  verifyOfferPrice,
} from "../lib/server/billing";
import {
  authorizeLifetime,
  subscriptionEligibility,
} from "../lib/server/stripe-events";

const cutoff = LIFETIME_ENDS_AT_MS / 1000;
test("Karachi midnight switches offers exactly and retires former request shapes", () => {
  assert.equal(
    getActiveOffer(new Date("2026-12-16T23:59:59.999+05:00")).id,
    "lifetime",
  );
  assert.equal(
    getActiveOffer(new Date("2026-12-17T00:00:00+05:00")).id,
    "monthly",
  );
  for (const plan of ["credits", "agency", "professional"])
    assert.equal(
      checkoutSchema.safeParse({ plan, interval: "month" }).success,
      false,
    );
  assert.equal(
    checkoutSchema.safeParse({ offer: "monthly", amount: 1 }).success,
    false,
  );
  const params = (offer: "lifetime" | "monthly", time: number) =>
    checkoutParameters(
      offer,
      "price",
      "workspace",
      "customer",
      time / 1000 + 3660,
      "https://app.example",
      time,
    );
  assert.throws(() => params("monthly", LIFETIME_ENDS_AT_MS - 1));
  assert.throws(() => params("lifetime", LIFETIME_ENDS_AT_MS));
  const last = params("lifetime", LIFETIME_ENDS_AT_MS - 1);
  assert.equal(last.mode, "payment");
  assert.equal(last.payment_intent_data?.capture_method, "manual");
  assert.ok(last.expires_at! > cutoff);
  assert.deepEqual(last.allowed_payment_method_types, ["card"]);
  assert.equal(
    params("lifetime", LIFETIME_ENDS_AT_MS - 45 * 60000).expires_at,
    cutoff,
  );
  const monthly = params("monthly", LIFETIME_ENDS_AT_MS);
  assert.equal(monthly.mode, "subscription");
  assert.equal(monthly.payment_intent_data, undefined);
  assert.equal(monthly.subscription_data?.metadata?.offer, "monthly");
});
test("only exact USD one-time and monthly Stripe prices pass validation", () => {
  assert.equal(formatOfferPrice("lifetime"), "$199");
  assert.equal(formatOfferPrice("monthly"), "$199");
  const base = {
    billing_scheme: "per_unit",
    active: true,
    currency: "usd",
    unit_amount: 19900,
    recurring: null,
  };
  verifyOfferPrice("lifetime", base as Stripe.Price);
  assert.throws(() =>
    verifyOfferPrice("lifetime", {
      ...base,
      unit_amount: 9900,
    } as Stripe.Price),
  );
  assert.throws(() => verifyOfferPrice("monthly", base as Stripe.Price));
  const monthly = {
    ...base,
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  };
  verifyOfferPrice("monthly", monthly as Stripe.Price);
  assert.throws(() => verifyOfferPrice("lifetime", monthly as Stripe.Price));
  assert.throws(() =>
    verifyOfferPrice("monthly", {
      ...monthly,
      unit_amount: 9900,
    } as Stripe.Price),
  );
  assert.throws(() =>
    verifyOfferPrice("monthly", {
      ...monthly,
      recurring: { ...monthly.recurring, interval: "year" },
    } as Stripe.Price),
  );
});
test("signed completion time controls capture, with late and duplicate authorizations released", async (t) => {
  const old = process.env.STRIPE_PRICE_LIFETIME;
  process.env.STRIPE_PRICE_LIFETIME = "price_test_lifetime";
  t.after(() => {
    if (old === undefined) delete process.env.STRIPE_PRICE_LIFETIME;
    else process.env.STRIPE_PRICE_LIFETIME = old;
  });
  const session = {
    id: "cs_demo",
    customer: "cus_demo",
    payment_intent: "pi_demo",
    metadata: { price_id: "price_test_lifetime" },
    client_reference_id: "wid",
    currency: "usd",
    amount_total: 19900,
  } as unknown as Stripe.Checkout.Session;
  const calls: string[] = [];
  const intent = {
    status: "requires_capture",
    capture_method: "manual",
    amount: 19900,
    currency: "usd",
    amount_capturable: 19900,
    customer: "cus_demo",
    metadata: { offer: "lifetime", workspace_id: "wid" },
  };
  const stripe = {
    checkout: {
      sessions: {
        listLineItems: async () => ({
          data: [{ price: { id: "price_test_lifetime" }, quantity: 1 }],
        }),
      },
    },
    paymentIntents: {
      retrieve: async () => intent,
      capture: async () => {
        calls.push("capture");
        return {
          ...intent,
          status: "succeeded",
          amount_received: 19900,
          latest_charge: { amount_refunded: 0 },
        };
      },
      cancel: async () => {
        calls.push("cancel");
      },
    },
  } as unknown as Stripe;
  assert.equal(
    (await authorizeLifetime(stripe, session, cutoff - 1, false)).status,
    "captured",
  );
  assert.equal(
    (await authorizeLifetime(stripe, session, cutoff, false)).status,
    "canceled",
  );
  assert.equal(
    (await authorizeLifetime(stripe, session, cutoff - 1, true)).status,
    "canceled",
  );
  await assert.rejects(
    authorizeLifetime(
      stripe,
      { ...session, amount_total: 9900 },
      cutoff - 1,
      false,
    ),
    /Unrecognized/,
  );
  assert.deepEqual(calls, ["capture", "cancel", "cancel"]);
});
test("existing recurring subscriptions keep entitlements and newly issued retired prices are rejected", (t) => {
  const prior = process.env.STRIPE_PRICE_PRO_MONTH,
    monthly = process.env.STRIPE_PRICE_MONTHLY;
  process.env.STRIPE_PRICE_PRO_MONTH = "old_pro";
  process.env.STRIPE_PRICE_MONTHLY = "current_monthly";
  t.after(() => {
    if (prior === undefined) delete process.env.STRIPE_PRICE_PRO_MONTH;
    else process.env.STRIPE_PRICE_PRO_MONTH = prior;
    if (monthly === undefined) delete process.env.STRIPE_PRICE_MONTHLY;
    else process.env.STRIPE_PRICE_MONTHLY = monthly;
  });
  const state = {
    lifetime: false,
    lifetimePurchasedAt: null,
    legacySalesEndedAt: 1000,
  };
  const account = { workspace_id: "wid", subscription_id: "existing" };
  const sub = (
    id: string,
    created: number,
    price: string,
    offer?: string,
    amountCents: number = OFFERS.monthly.amountCents,
  ) =>
    ({
      id,
      created,
      metadata: { workspace_id: "wid", offer },
      items: {
        data: [
          {
            quantity: 1,
            price: {
              id: price,
              unit_amount: amountCents,
              currency: "usd",
              recurring: { interval: "month", interval_count: 1 },
            },
          },
        ],
      },
    }) as unknown as Stripe.Subscription;
  assert.equal(
    subscriptionEligibility(
      sub("existing", 500, "old_pro", undefined, 9900),
      account,
      state,
    ),
    "professional",
  );
  assert.equal(
    subscriptionEligibility(sub("new", 1500, "old_pro"), account, state),
    "retired",
  );
  assert.equal(
    subscriptionEligibility(
      sub("monthly", cutoff - 1, "current_monthly", "monthly"),
      account,
      state,
    ),
    "retired",
  );
  assert.equal(
    subscriptionEligibility(
      sub("monthly", cutoff, "current_monthly", "monthly"),
      account,
      state,
    ),
    "agency",
  );
  assert.equal(
    subscriptionEligibility(
      sub("monthly", cutoff, "current_monthly", "monthly", 9900),
      account,
      state,
    ),
    "retired",
  );
  assert.equal(
    subscriptionEligibility(
      sub("monthly", cutoff, "obsolete_price", "monthly", 19900),
      account,
      state,
    ),
    "retired",
  );
  assert.equal(
    subscriptionEligibility(
      sub("monthly", cutoff, "current_monthly", "monthly"),
      account,
      { ...state, lifetime: true, lifetimePurchasedAt: cutoff - 1 },
    ),
    "retired",
  );
});

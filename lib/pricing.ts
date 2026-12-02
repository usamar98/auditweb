/** Midnight on 17 December 2026 in Asia/Karachi (UTC+05:00). */
export const LIFETIME_ENDS_AT = "2026-12-16T19:00:00.000Z";
export const LIFETIME_ENDS_AT_MS = Date.parse(LIFETIME_ENDS_AT);
export const MONTHLY_PACKAGE_ALLOWANCE = 60;
export const OFFERS = {
  lifetime: {
    id: "lifetime",
    name: "Lifetime",
    amountCents: 19900,
    mode: "payment",
  },
  monthly: {
    id: "monthly",
    name: "Monthly",
    amountCents: 19900,
    mode: "subscription",
  },
} as const;
export type OfferId = keyof typeof OFFERS;

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  trailingZeroDisplay: "stripIfInteger",
});

export function formatOfferPrice(id: OfferId) {
  return usd.format(OFFERS[id].amountCents / 100);
}

export function getActiveOffer(at: Date | number = Date.now()) {
  return Number(at) < LIFETIME_ENDS_AT_MS ? OFFERS.lifetime : OFFERS.monthly;
}

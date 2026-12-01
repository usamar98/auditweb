import type { OfferId } from "@/lib/pricing";
import type { BillingAccess } from "./types";

export type PurchaseIntent = OfferId | "available";
export type OfferQuery = {
  offer?: string | string[];
  plan?: string | string[];
};
const storageKey = "pitchaudit-onboard-plan";

export function purchaseIntent(
  offer: unknown,
  legacyPlan?: unknown,
): PurchaseIntent | null {
  if (offer === "lifetime" || offer === "monthly" || offer === "available")
    return offer;
  if (legacyPlan === "professional" || legacyPlan === "agency")
    return "available";
  return null;
}

export function offerPath(path: string, intent: PurchaseIntent | null) {
  return intent ? path + "?offer=" + intent : path;
}

export function rememberOffer(intent: PurchaseIntent | null) {
  try {
    if (intent) localStorage.setItem(storageKey, intent);
    else localStorage.removeItem(storageKey);
  } catch {
    // The confirmation URL and signup metadata also carry the selection.
  }
}

export function consumeOffer(): PurchaseIntent | null {
  try {
    const saved = localStorage.getItem(storageKey);
    localStorage.removeItem(storageKey);
    return purchaseIntent(saved, saved?.split(":")[0]);
  } catch {
    return null;
  }
}

export function accessLabel(plan: string, billing?: BillingAccess) {
  if (billing?.lifetime) return "Lifetime access";
  if (plan === "free") return "Free preview";
  if (plan === "professional") return "Professional subscription";
  return "Subscription access";
}

export function checkoutState(
  id: OfferId,
  active: OfferId | null,
  billing?: BillingAccess,
) {
  if (!active || !billing)
    return { enabled: false, label: "Checking availability" };
  if (id === "lifetime" && billing.lifetime)
    return { enabled: false, label: "Lifetime access active" };
  if (id !== active)
    return {
      enabled: false,
      label: id === "monthly" ? "Opens 17 December" : "Offer ended",
    };
  if (billing.lifetime)
    return { enabled: false, label: "Lifetime access active" };
  if (id === "monthly" && billing.hasSubscription)
    return { enabled: false, label: "Subscription on file" };
  return {
    enabled: true,
    label:
      id === "lifetime"
        ? billing.hasSubscription
          ? "Switch to Lifetime"
          : "Get Lifetime access"
        : "Subscribe monthly",
  };
}

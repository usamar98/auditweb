import type { SalesTemplate } from "../sales/types";
import type { Opportunity, LeadContact } from "./types";
import type { ProspectSignals } from "@/components/workspace/types";

// Use only an explicit WhatsApp destination. Drop tracking and prefilled messages.
export function whatsappLink(value: string) {
  try {
    const url = new URL(value);
    if (
      !/^https?:$/.test(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    )
      return;
    const number = /^(www\.)?wa\.me$/.test(url.hostname)
      ? url.pathname.match(/^\/(\d+)\/?$/)?.[1]
      : /^(?:www\.|api\.|web\.)?whatsapp\.com$/.test(url.hostname) &&
          /^\/send\/?$/.test(url.pathname)
        ? url.searchParams.get("phone")?.replace(/^\+/, "")
        : undefined;
    if (number && /^[1-9]\d{6,14}$/.test(number))
      return "https://wa.me/" + number;
  } catch {
    /* Not a public WhatsApp link. */
  }
}

export function mapsLink(
  item: Pick<Opportunity, "name" | "location"> & Partial<Opportunity>,
) {
  if (
    item.source === "dataforseo" &&
    item.sourceUrl &&
    /^https:\/\/(?:www\.google\.com\/maps\/search\/\?|maps\.google\.com\/\?cid=)/.test(
      item.sourceUrl,
    )
  )
    return item.sourceUrl;
  const point = item.coordinates;
  const query =
    point && /(?:^|, )Near /i.test(item.location)
      ? point.latitude + "," + point.longitude
      : [item.name, item.location, item.market?.country]
          .filter(Boolean)
          .join(", ");
  return (
    "https://www.google.com/maps/search/?" +
    new URLSearchParams({ api: "1", query })
  );
}

export function contactChannel(c: Pick<LeadContact, "kind" | "value">) {
  return c.kind === "social" && whatsappLink(c.value) ? "whatsapp" : c.kind;
}

export function directContact(c: Pick<LeadContact, "kind" | "value">) {
  return ["email", "phone", "whatsapp"].includes(contactChannel(c));
}

export function leadAdvice(
  item: Opportunity,
  prior?: ProspectSignals,
): { service: SalesTemplate; reason: string } {
  const page = item.pageSignals;
  const score = page?.mobileScore ?? prior?.performance;
  const has = (label: string) => item.evidence.some((e) => e.label === label);
  if (!item.url)
    return {
      service: "New website development",
      reason:
        item.websiteStatus === "social_only"
          ? "The listing points to a social profile. Ask whether a dedicated site would help customers enquire."
          : "No website appears in this listing. Confirm the current address before proposing a new site.",
    };
  if (page?.viewport === false || has("Mobile viewport missing"))
    return {
      service: "Website redesign",
      reason:
        "The checked page lacks a mobile viewport. Start with how the page fits a phone screen.",
    };
  if (score != null && score < 50)
    return {
      service: "Landing-page optimization",
      reason:
        "The measured mobile score was " +
        score +
        "/100. Review load time before proposing changes.",
    };
  if (has("Page title missing"))
    return {
      service: "SEO services",
      reason:
        "The checked page lacks a title. Show how a descriptive title could identify this business in search.",
    };
  if (has("Form fields need labels") || item.id.startsWith("sponsored-ad:"))
    return { service: "Landing-page optimization", reason: item.pitchAngle };
  if (
    page &&
    !page.booking &&
    /dent|salon|clinic|spa\b|restaurant|barber/i.test(item.industry)
  )
    return {
      service: "Business automation",
      reason:
        "No booking link appeared in the checked HTML. Ask how the team handles appointments or reservations.",
    };
  if (page && !page.contact)
    return {
      service: "Landing-page optimization",
      reason:
        "The checked HTML had no phone link, email link or form. Review the inquiry path.",
    };
  if (page?.technologies.includes("Shopify"))
    return {
      service: "Shopify optimization",
      reason:
        "Shopify detected. Check the journey from product page to checkout before recommending work.",
    };
  if (page?.technologies.includes("WordPress"))
    return {
      service: "WordPress maintenance",
      reason:
        "WordPress detected. Ask how updates and backups are handled before recommending maintenance.",
    };
  return { service: "Website redesign", reason: item.pitchAngle };
}

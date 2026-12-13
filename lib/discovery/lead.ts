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

// Older Overture shortlist entries stored the map pin only in the source URL.
export function listingPoint(item: Partial<Opportunity>) {
  if (item.coordinates) return item.coordinates;
  if (item.source !== "overture") return;
  const match = item.sourceUrl?.match(
    /^https:\/\/explore\.overturemaps\.org\/[^#]*#\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/,
  );
  if (!match) return;
  const latitude = Number(match[1]),
    longitude = Number(match[2]);
  if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)
    return { latitude, longitude };
}

export function mapsLink(
  item: Pick<Opportunity, "name" | "location"> & Partial<Opportunity>,
) {
  if (item.googleMaps) return item.googleMaps.sourceUrl;
  if (
    item.source === "dataforseo" &&
    item.sourceUrl &&
    /^https:\/\/(?:www\.google\.com\/maps\/search\/\?|maps\.google\.com\/\?cid=)/.test(
      item.sourceUrl,
    )
  )
    return item.sourceUrl;
  const point = listingPoint(item);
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

export const presenceLabels = {
  not_listed: "Website unverified",
  social_only: "Social profile listed",
  website: "Website available",
};

// Keep the signed directory record intact. A missing directory field never
// clears a website already supplied by the workspace.
export function leadPresence(
  item: Opportunity,
  saved?: { url?: string | null },
  profileWebsite?: string | null,
) {
  const savedWebsite = profileWebsite || saved?.url;
  const website =
    item.googleMaps?.addedWebsite && savedWebsite
      ? savedWebsite
      : item.url || savedWebsite || null;
  const changed =
    !!item.url &&
    website === item.url &&
    saved?.url !== undefined &&
    saved.url !== item.url;
  const status = website
    ? "website"
    : item.websiteStatus === "social_only"
      ? "social_only"
      : "not_listed";
  return {
    website,
    changed,
    status,
    priority: item.url && item.url === website ? item.priority : "review",
  } as const;
}

export function searchWebsiteLink(
  item: Pick<Opportunity, "name" | "location">,
) {
  return (
    "https://www.google.com/search?" +
    new URLSearchParams({
      q: [item.name, item.location, "official website"].join(" "),
    })
  );
}

export function multiplePhones(
  contacts: Pick<LeadContact, "kind" | "value">[],
) {
  return (
    new Set(
      contacts
        .filter((c) => c.kind === "phone")
        .map((c) => c.value.replace(/\D/g, "")),
    ).size > 1
  );
}

export function leadAdvice(
  item: Opportunity,
  prior?: ProspectSignals,
): { service?: SalesTemplate; reason: string } {
  const page = item.pageSignals;
  const score = page?.mobileScore ?? prior?.performance;
  const has = (label: string) => item.evidence.some((e) => e.label === label);
  if (!item.url && item.googleMaps)
    return {
      reason:
        "The matching Google Maps listing has no usable website link. A separate website may still exist.",
    };
  if (!item.url)
    return {
      reason:
        item.websiteStatus === "social_only"
          ? "The directory links to a social profile. Check for a separate business website before pitching."
          : "The directory did not supply a website. Check the business name and address on Google Maps before pitching.",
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

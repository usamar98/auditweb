import { inspectHtml } from "../intelligence/observations";
import { isBusinessResearchHost } from "../research/business-host";
import { safeFetch, validatePublicUrl } from "../intelligence/network";
import { crawlPolicy } from "../../worker/policy";
import type { LeadContact, Opportunity } from "../discovery/types";
import { directContact, whatsappLink } from "../discovery/lead";
import {
  extractBusinessContacts,
  phoneNumber,
  publicMailbox,
} from "../research/contacts-server";

type Listing = Pick<
  Opportunity,
  "id" | "name" | "industry" | "location" | "source" | "sourceUrl" | "checkedAt"
> & {
  links: (string | undefined | null)[];
  socialLinks?: string[];
  phones?: (string | undefined | null)[];
  emails?: (string | undefined | null)[];
  whatsapp?: string;
  coordinates?: Opportunity["coordinates"];
  rating?: number | null;
  reviewCount?: number | null;
};

const socialHosts = [
  "facebook.com",
  "fb.com",
  "fb.me",
  "instagram.com",
  "linkedin.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "linktr.ee",
  "wa.me",
  "whatsapp.com",
];
const isSocial = (url: URL) =>
  socialHosts.some(
    (host) => url.hostname === host || url.hostname.endsWith("." + host),
  );

function usableLinks(links: Listing["links"]) {
  const usable: URL[] = [];
  for (const entry of links) {
    const raw = entry?.trim();
    if (!raw) continue;
    try {
      usable.push(
        validatePublicUrl(
          /^[\w-]+\.[^/:\s]+(?:[/?#]|$)/i.test(raw) ? "https://" + raw : raw,
        ),
      );
    } catch {
      /* An invalid link cannot substantiate a website finding. */
    }
  }
  return usable;
}

export function mergeContacts(contacts: LeadContact[]) {
  return [...new Map(contacts.map((c) => [c.kind + "/" + c.value, c])).values()]
    .sort((a, b) => Number(directContact(b)) - Number(directContact(a)))
    .slice(0, 10);
}

export function listingOpportunity(input: Listing): Opportunity | null {
  const {
    links,
    socialLinks = [],
    phones = [],
    emails = [],
    whatsapp,
    ...fields
  } = input;
  const usable = usableLinks(links);
  const website = usable.find((url) => !isSocial(url));
  const profiles = usableLinks(socialLinks);
  const social = usable.find(isSocial) || profiles[0];
  if ([...links, ...socialLinks].some((v) => v?.trim()) && !website && !social)
    return null;
  const status = website ? "website" : social ? "social_only" : "not_listed";
  const { name, sourceUrl, checkedAt } = fields;
  const contacts: LeadContact[] = [];
  function add(kind: LeadContact["kind"], value?: string) {
    if (value && value.length <= 500)
      contacts.push({
        kind,
        value,
        source_url: sourceUrl,
        observed_at: checkedAt,
        verification:
          kind === "email"
            ? "Directory mailbox · deliverability untested"
            : "Published in business listing",
      });
  }
  for (const phone of phones)
    for (const entry of phone?.split(";") ?? [])
      add("phone", phoneNumber(entry));
  for (const email of emails)
    for (const entry of email?.split(";") ?? [])
      add("email", publicMailbox(entry));
  if (whatsapp) {
    const explicitNumber = phoneNumber(whatsapp);
    add(
      "social",
      whatsappLink(
        explicitNumber
          ? "https://wa.me/" + explicitNumber.replace(/^\+/, "")
          : whatsapp,
      ),
    );
  }
  for (const url of [...usable, ...profiles]) {
    if (!isSocial(url)) continue;
    const wa = whatsappLink(url.href);
    if (wa) add("social", wa);
    else if (
      url === social &&
      !/(?:^|\.)(?:whatsapp\.com|wa\.me)$/.test(url.hostname)
    )
      add("social", url.href);
  }
  const observation =
    input.source === "cnpj" || input.source === "sirene"
      ? "This register does not report website ownership. Check the business website separately."
      : website
        ? `The listing for ${name} links to ${website.hostname}.`
        : social
          ? `The listing for ${name} points to ${social.hostname}. A separate website may exist.`
          : `The source record for ${name} has an empty website field. Website ownership is unknown.`;
  const evidence: Opportunity["evidence"] = [
    {
      label: website
        ? "Website listed"
        : social
          ? "Social profile listed"
          : "Website missing from directory",
      detail: observation,
      url: sourceUrl,
      checkedAt,
    },
  ];
  const rating = input.rating ?? null,
    reviewCount = input.reviewCount ?? null;
  if (rating != null && (reviewCount == null || reviewCount > 0)) {
    evidence.push({
      label: "Customer rating",
      detail: `The directory shows ${rating.toFixed(1)} out of 5${reviewCount == null ? "" : " from " + reviewCount + " ratings"} for ${name}.`,
      url: sourceUrl,
      checkedAt,
    });
  }
  return {
    ...fields,
    ...(contacts.length ? { contacts: mergeContacts(contacts) } : {}),
    rating,
    reviewCount,
    url: website?.href ?? null,
    socialUrl: social?.href ?? null,
    websiteStatus: status,
    priority: "review",
    pitchAngle: website
      ? "Review the customer journey before pitching a change."
      : "Check for an existing website before choosing a service.",
    evidence,
  };
}

export function homepageEvidence(
  row: Opportunity,
  bytes: Buffer,
  pageUrl: string,
  checkedAt: string,
): Opportunity {
  const { raw } = inspectHtml(bytes, pageUrl);
  const contacts = mergeContacts([
    ...(row.contacts ?? []),
    ...extractBusinessContacts(bytes, pageUrl, checkedAt),
  ]);
  if (contacts.length) row = { ...row, contacts };
  const findings: Opportunity["evidence"] = [];
  if (!raw.viewport)
    findings.push({
      label: "Mobile viewport missing",
      detail: `The HTML served by ${new URL(pageUrl).hostname} has no mobile viewport declaration.`,
      url: pageUrl,
      checkedAt,
    });
  if (raw.forms.unlabeledFields)
    findings.push({
      label: "Form fields need labels",
      detail: `The page HTML contains ${raw.forms.unlabeledFields} form field(s) without an associated label or accessible name.`,
      url: pageUrl,
      checkedAt,
    });
  if (!raw.title)
    findings.push({
      label: "Page title missing",
      detail:
        "The linked page’s HTML contains no nonempty title for search results and browser tabs.",
      url: pageUrl,
      checkedAt,
    });
  const pageSignals = {
    technologies: raw.technologyEvidence.map((t) => t.name),
    contact: raw.links.phone || raw.links.email || raw.forms.total > 0,
    booking: raw.links.booking,
    viewport: raw.viewport,
    mobileScore: raw.performance.mobile?.score ?? null,
    inspectedUrl: pageUrl,
    checkedAt,
  };
  if (!findings.length) return { ...row, pageSignals };
  const angles: Record<string, string> = {
    "Mobile viewport missing":
      "Show how a mobile layout could make this page easier to read and use.",
    "Form fields need labels":
      "Offer to make the enquiry form easier to complete using assistive technology.",
    "Page title missing":
      "Show how a descriptive page title could identify the business and its services in search.",
  };
  return {
    ...row,
    pageSignals,
    evidence: [...findings, ...row.evidence].slice(0, 10),
    priority: findings.length >= 2 ? "high" : "medium",
    pitchAngle: angles[findings[0].label],
  };
}

export function rankOpportunities(rows: Opportunity[]) {
  const weights = { high: 3, medium: 2, review: 1 };
  return rows.sort(
    (a, b) =>
      weights[b.priority] - weights[a.priority] ||
      Number(!!b.contacts?.some(directContact)) -
        Number(!!a.contacts?.some(directContact)) ||
      b.evidence.length - a.evidence.length ||
      (b.reviewCount ?? 0) - (a.reviewCount ?? 0) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}

export async function checkLinkedSites(rows: Opportunity[]) {
  const checked = new Map<string, Opportunity>();
  const sites = rows
    .filter((row) => row.url)
    .sort(
      (a, b) =>
        Number(!!b.googleMaps?.addedWebsite) -
        Number(!!a.googleMaps?.addedWebsite),
    )
    .slice(0, 4);
  const signal = AbortSignal.timeout(6500);
  const policy = crawlPolicy(signal);
  // Two sites at a time share a single deadline. Failed or disallowed checks add no finding.
  for (let start = 0; start < sites.length && !signal.aborted; start += 2) {
    await Promise.all(
      sites.slice(start, start + 2).map(async (row) => {
        try {
          const page = await safeFetch(row.url!, {
            ...policy.options,
            beforeRequest: async (url) => {
              if (!isBusinessResearchHost(url))
                throw new Error("Unsupported website source");
              await policy.authorize(url);
            },
            bytes: 300_000,
            timeout: 3200,
            redirects: 2,
          });
          if (
            page.status === 200 &&
            ["text/html", "application/xhtml+xml"].includes(page.type) &&
            page.bytes.length
          ) {
            checked.set(
              row.id,
              homepageEvidence(
                row,
                page.bytes,
                page.url,
                new Date().toISOString(),
              ),
            );
          }
        } catch {
          /* A failed fetch is not evidence of a broken site. */
        }
      }),
    );
  }
  return rows.map((row) => checked.get(row.id) ?? row);
}

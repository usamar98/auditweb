import { whatsappLink } from "../discovery/lead";
import type { LeadContact } from "../discovery/types";
import { loadBuffer } from "cheerio";
import { z } from "zod";
import { isBusinessResearchHost } from "./business-host";
import { safeFetch, validatePublicUrl } from "../intelligence/network";
import { crawlPolicy } from "../../worker/policy";
import { hashToken, HttpError } from "../server/http";
import { checked, service } from "../server/session";
import type { ResearchContact } from "./intelligence";

const officeMailbox =
  /^(?:info|hello|office|contact|sales|bookings?|appointments?|enquiries|inquiries|support|service|admin|team|orders|reception|marketing|business|customerservice|estimates|quotes|contacto|ventas|reservas|contato|vendas|atendimento|comercial|accueil|devis|kontakt|vertrieb|anfragen|boekingen|verkoop|contatti|vendite|biuro|iletisim|kontak)@/i;
export function publicMailbox(raw: string) {
  const value = raw.trim().toLowerCase();
  return officeMailbox.test(value) && z.email().safeParse(value).success
    ? value
    : undefined;
}

export function phoneNumber(raw: string) {
  const value = raw.replace(/[\s().-]/g, "");
  return /^\+?\d{7,16}$/.test(value) ? value : undefined;
}

const social =
  /^(?:www\.)?(?:facebook\.com|instagram\.com|linkedin\.com|youtube\.com|x\.com)$/i;
export function contactDigest(
  wid: string,
  kind: ResearchContact["kind"],
  value: string,
): string {
  const whatsapp = kind === "social" && whatsappLink(value);
  if (whatsapp)
    return contactDigest(wid, "phone", "+" + whatsapp.split("/").pop());
  const normalized =
    kind === "email"
      ? value.trim().toLowerCase()
      : kind === "phone"
        ? value.replace(/[^+0-9]/g, "")
        : value.trim();
  return hashToken([wid, kind, normalized].join("\n"));
}
export async function assertEmailAllowed(wid: string, email: string) {
  const blocked = checked(
    await service()
      .from("research_suppressions")
      .select("digest")
      .eq("workspace_id", wid)
      .eq("digest", contactDigest(wid, "email", email))
      .maybeSingle(),
  );
  if (blocked)
    throw new HttpError(409, "This address is suppressed in this workspace.");
}
export async function suppressEmailDigest(wid: string, digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest))
    throw new HttpError(400, "Invalid opt-out.");
  checked(await service().rpc("suppress_research_digest", { wid, d: digest }));
}
export function extractBusinessContacts(
  bytes: Buffer,
  page: string,
  date: string,
): LeadContact[] {
  const $ = loadBuffer(bytes),
    result = new Map<string, LeadContact>(),
    base = new URL(page);
  if (
    /captcha|verify you are human|just a moment|attention required/i.test(
      $("title").text(),
    )
  )
    return [];
  const add = (kind: LeadContact["kind"], value: string) => {
    if (result.size < 24 && value.length <= 500 && page.length <= 2048)
      result.set(kind + "/" + value, {
        kind,
        value,
        source_url: page,
        observed_at: date,
        verification:
          kind === "email"
            ? "Published business mailbox · deliverability untested"
            : "Published on business website",
      });
  };
  $("a[href]")
    .slice(0, 650)
    .each((_, el) => {
      const href = ($(el).attr("href") || "").trim();
      if (/^mailto:/i.test(href)) {
        const email = publicMailbox(href.slice(7).split("?")[0]);
        if (email) add("email", email);
      } else if (/^tel:/i.test(href)) {
        const phone = phoneNumber(href.slice(4));
        if (phone) add("phone", phone);
      } else {
        try {
          const url = validatePublicUrl(new URL(href, base).href);
          const whatsapp = whatsappLink(url.href);
          if (whatsapp) return add("social", whatsapp);
          url.hash = "";
          url.search = "";
          if (
            url.origin === base.origin &&
            /(?:^|\/)(?:contact(?:-us)?|contactus|contacto|contactenos|contato|fale-conosco|nous-contacter|contactez-nous|kontakt|contatti|iletisim|kontak|hubungi-kami)(?:\/|\.|$)/i.test(
              url.pathname,
            )
          )
            add("contact_page", url.href);
          else if (
            social.test(url.hostname) &&
            /^\/(?:company\/[\w.-]+|@?[\w.-]+)\/?$/.test(url.pathname) &&
            !/^\/(?:intent|shar(?:er|e)|watch|in|login|groups)(?:[./]|$)/i.test(
              url.pathname,
            ) &&
            (!/linkedin\.com$/.test(url.hostname) ||
              url.pathname.startsWith("/company/"))
          )
            add("social", url.href);
        } catch {
          /* Unsupported links are not contact evidence. */
        }
      }
    });
  return [...result.values()];
}
export async function collectBusinessContacts(address: string) {
  const policy = crawlPolicy(AbortSignal.timeout(15000)),
    date = new Date().toISOString();
  async function read(url: string, origin?: string) {
    const r = await safeFetch(validatePublicUrl(url).href, {
      ...policy.options,
      bytes: 500000,
      timeout: 6000,
      redirects: 2,
      beforeRequest: async (dest) => {
        if (!isBusinessResearchHost(dest))
          throw new Error(
            "This profile is outside supported business website sources.",
          );
        if (origin && dest.origin !== origin)
          throw new Error("External contact redirect");
        await policy.authorize(dest);
      },
    });
    if (
      r.status !== 200 ||
      !["text/html", "application/xhtml+xml"].includes(r.type)
    )
      throw new Error("Page unavailable");
    return { url: r.url, items: extractBusinessContacts(r.bytes, r.url, date) };
  }
  let home;
  try {
    home = await read(address);
  } catch {
    throw new HttpError(
      422,
      "The website could not be checked under its public crawl policy.",
    );
  }
  const contactPage = home.items.find(
    (c) => c.kind === "contact_page" && c.value !== home.url,
  );
  let items = home.items;
  if (contactPage) {
    try {
      items = [
        ...items,
        ...(await read(contactPage.value, new URL(home.url).origin)).items,
      ];
    } catch {
      /* Homepage findings have their own attribution. */
    }
  }
  return {
    date,
    items: [
      ...new Map(items.map((c) => [c.kind + "/" + c.value, c])).values(),
    ].slice(0, 24),
  };
}

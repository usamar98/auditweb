import { load } from "cheerio";
import { safeFetch, validatePublicUrl } from "../intelligence/network";
import { manualClassification, types } from "./model";

const restricted = [
  "linkedin.com",
  "reddit.com",
  "x.com",
  "twitter.com",
  "upwork.com",
  "fiverr.com",
  "facebook.com",
  "instagram.com",
];
const tidy = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
export function approvedSource(input: string, configured: string) {
  const url = validatePublicUrl(input),
    host = url.hostname.toLowerCase();
  const allow = configured
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return (
    url.protocol === "https:" &&
    allow.includes(host) &&
    !restricted.some((s) => s === host || host.endsWith("." + s))
  );
}
export async function verifyAuthorizedSource(
  url: string,
  evidence: string,
  configured: string,
  fetcher = safeFetch,
) {
  if (!approvedSource(url, configured))
    throw new Error(
      "The source domain requires operator authorization before verification.",
    );
  const got = await fetcher(url, {
    redirects: 0,
    timeout: 7000,
    bytes: 500000,
  });
  if (
    got.status !== 200 ||
    !["text/html", "text/plain", "application/xhtml+xml"].includes(got.type)
  )
    throw new Error("An accessible HTML or text source is required.");
  const dom = load(got.bytes.toString("utf8"));
  dom("script,style,noscript,template,[hidden]").remove();
  const text = tidy(dom.text()),
    quoted = tidy(evidence),
    classification = manualClassification(quoted);
  const present = quoted.length >= 20 && text.includes(quoted);
  const closed =
    /\b(?:applications? (?:are )?closed|no longer accepting (?:bids|applications|proposals)|(?:request|tender) (?:was |is )?(?:withdrawn|closed|awarded)|deadline (?:has )?passed)\b/i.test(
      text,
    );
  const open =
    present &&
    !closed &&
    (classification === types[0] || classification === types[1]) &&
    /\b(?:open for (?:applications|proposals|bids)|(?:currently |now )?accepting (?:applications|proposals|bids)|applications? (?:are )?open|inviting proposals)\b/i.test(
      quoted,
    );
  return {
    source_status: present ? "available" : "unverified",
    status: closed ? "closed" : open ? "open" : "unknown",
    classification: present ? classification : types[4],
  };
}

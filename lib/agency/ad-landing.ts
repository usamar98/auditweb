import { compareAdCopy } from "../ad-relevance";
import {
  safeFetch,
  validatePublicUrl,
  type SafeOptions,
} from "../intelligence/network";
import { inspectHtml } from "../intelligence/observations";
import { isBusinessResearchHost } from "../research/business-host";
import { crawlPolicy } from "../../worker/policy";

const intermediaries = [
  "googleadservices.com",
  "doubleclick.net",
  "googlesyndication.com",
  "googleads.com",
  "googletagmanager.com",
  "google-analytics.com",
  "bing.com",
  "clickserve.com",
  "adform.net",
  "clickmeter.com",
  "linksynergy.com",
  "s.click.aliexpress.com",
  "clickbank.net",
  "r.msn.com",
  "yahoo.com",
  "goo.gl",
  "bit.ly",
  "tinyurl.com",
  "lnkd.in",
];
const trackingPath =
  /(?:^|\/)(?:aclk|adclick|ad_click|click|clicktrack|track|tracking|redir|redirect|pagead|pcs\/click)(?:[./;]|$)/i;
const destinationParameter =
  /^(?:adurl|redirect(?:_?uri|_?url)?|destination(?:_?url)?|dest(?:_?url)?|target(?:_?url)?|url|lpurl)$/i;
const attributionParameter =
  /^(?:utm_.+|gad_.+|gclid|dclid|gclsrc|gbraid|wbraid|srsltid|msclkid|fbclid|yclid|twclid|ttclid|_gl|_ga)$/i;

/** Accept advertiser destinations only. Keep functional query parameters such as a service or location ID. */
export function directAdLandingUrl(input: string): string | null {
  try {
    const url = validatePublicUrl(input);
    url.hostname = url.hostname.replace(/\.$/, "");
    if (
      !isBusinessResearchHost(url) ||
      /(?:^|\.)google\.(?:[a-z]{2,3}\.)?[a-z]{2,3}$/i.test(url.hostname) ||
      intermediaries.some(
        (host) => host === url.hostname || url.hostname.endsWith("." + host),
      ) ||
      trackingPath.test(decodeURIComponent(url.pathname))
    )
      return null;
    for (const key of [...url.searchParams.keys()]) {
      if (destinationParameter.test(key)) return null;
      if (attributionParameter.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return null;
  }
}

export interface AdLandingCheck {
  status: "checked" | "unavailable";
  url: string;
  checkedAt: string;
  summary: string;
  signals: { label: string; value: string }[];
}

type Dependencies = {
  fetch: typeof safeFetch;
  policy: (
    signal: AbortSignal,
    guard: NonNullable<SafeOptions["beforeRequest"]>,
  ) => { authorize(url: URL): Promise<unknown> };
  now: () => Date;
};

export async function checkAdLanding(
  landingUrl: string,
  adCopy: string,
  dependencies: Dependencies = {
    fetch: safeFetch,
    policy: crawlPolicy,
    now: () => new Date(),
  },
): Promise<AdLandingCheck> {
  const destination = directAdLandingUrl(landingUrl);
  const checkedAt = dependencies.now().toISOString();
  const unavailable = (summary: string): AdLandingCheck => ({
    status: "unavailable",
    url: destination || "",
    checkedAt,
    summary,
    signals: [],
  });
  if (!destination)
    return unavailable(
      "A direct advertiser landing page is required for this check.",
    );
  const first = new URL(destination);
  const advertiserHost = first.hostname.replace(/^www\./, "");
  const guard = async (next: URL) => {
    const clean = directAdLandingUrl(next.href);
    if (
      clean !== next.href ||
      next.hostname.replace(/^www\./, "") !== advertiserHost ||
      (first.protocol === "https:" && next.protocol !== "https:")
    )
      throw new Error(
        "The redirect left the advertiser’s direct landing page.",
      );
  };
  try {
    const signal = AbortSignal.timeout(6500);
    const policy = dependencies.policy(signal, guard);
    const page = await dependencies.fetch(destination, {
      signal,
      bytes: 300_000,
      timeout: 6000,
      redirects: 2,
      beforeRequest: async (url) => {
        await guard(url);
        await policy.authorize(url);
      },
    });
    if (
      page.status !== 200 ||
      !["text/html", "application/xhtml+xml"].includes(page.type)
    )
      return unavailable(
        "The advertiser did not return a readable public HTML page.",
      );
    await guard(new URL(page.url));
    const { raw } = inspectHtml(page.bytes, page.url);
    const accessPage =
      /^(?:just a moment|access denied|checking your browser|verify (?:that )?you are human|captcha|security checkpoint)(?:[.!…\s|–-].*)?$/i;
    if (
      accessPage.test(raw.title) ||
      (!raw.title &&
        !raw.headings.length &&
        !raw.description &&
        !raw.forms.total) ||
      /(?:id=["']challenge-form["']|<title[^>]*>[^<]*attention required[^<]*cloudflare)/i.test(
        page.bytes.toString("utf8"),
      )
    )
      return unavailable(
        "The site returned an access screen or no readable landing-page content.",
      );
    const comparison = compareAdCopy(adCopy, raw);
    const hasCopy = comparison.matched.length + comparison.absent.length > 0;
    const signals = [];
    if (hasCopy) {
      signals.push(
        {
          label: "Matched ad terms",
          value:
            comparison.matched.join(", ") || "None in the sampled page text",
        },
        {
          label: "Ad terms to review",
          value: comparison.absent.join(", ") || "All sampled terms matched",
        },
      );
    }
    signals.push(
      {
        label: "Call to action",
        value: raw.links.actions
          ? "Recognized action text in the HTML"
          : "No recognized action text in the HTML",
      },
      {
        label: "Booking",
        value: raw.links.booking
          ? "Booking link detected in the HTML"
          : "No booking link detected in the HTML",
      },
      {
        label: "Forms and required fields",
        value: `${raw.forms.total} form${raw.forms.total === 1 ? "" : "s"}, ${raw.forms.requiredFields} required field${raw.forms.requiredFields === 1 ? "" : "s"} in the HTML`,
      },
    );
    return {
      status: "checked",
      url: page.url,
      checkedAt,
      summary: hasCopy
        ? comparison.summary
        : "Checked the landing-page HTML. The ad has no comparable terms.",
      signals,
    };
  } catch {
    return unavailable(
      "The page could not be checked within its crawl permissions, safe redirects or request limits.",
    );
  }
}

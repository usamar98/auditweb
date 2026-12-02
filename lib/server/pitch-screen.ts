import { safeFetch, validatePublicUrl } from "../intelligence/network";
import { inspectHtml } from "../intelligence/observations";
import { isBusinessResearchHost } from "../research/business-host";
import { crawlPolicy } from "../../worker/policy";

export type ScreenEvidence = {
  source: "homepage" | "completed_audit" | "unknown";
  url: string;
  observedAt: string;
  summary: string;
  findings: string[];
};

export type ScreenResult = { score: number | null; evidence: ScreenEvidence };

export function inspectPitchHomepage(
  bytes: Buffer,
  url: string,
  observedAt: string,
): ScreenResult {
  const { raw } = inspectHtml(bytes, url);
  const findings: string[] = [];
  let score = 0;
  function finding(points: number, description: string) {
    score += points;
    findings.push(description);
  }
  if (!raw.viewport)
    finding(25, "No mobile viewport declaration in the page HTML (+25).");
  if (!raw.title) finding(20, "No page title in the HTML (+20).");
  if (!raw.description) finding(10, "No meta description in the HTML (+10).");
  if (raw.forms.unlabeledFields)
    finding(
      25,
      `${raw.forms.unlabeledFields} form field(s) without an accessible label in the HTML (+25).`,
    );
  if (raw.images.missingAlt)
    finding(
      10,
      `${raw.images.missingAlt} image(s) without an alt attribute in the HTML (+10).`,
    );
  if (!raw.headings.some((heading) => heading.level === 1))
    finding(10, "No first-level heading in the page HTML (+10).");
  return {
    score,
    evidence: {
      source: "homepage",
      url,
      observedAt,
      findings,
      summary: findings.length
        ? `${findings.length} of six HTML checks found opportunities to review.`
        : "All six homepage HTML checks passed.",
    },
  };
}

export async function screenPitchHomepage(
  input: string,
  dependencies: {
    fetch: typeof safeFetch;
    policy: (signal: AbortSignal) => {
      authorize: (url: URL) => Promise<unknown>;
    };
    now: () => Date;
  } = {
    fetch: safeFetch,
    policy: crawlPolicy,
    now: () => new Date(),
  },
): Promise<ScreenResult> {
  const observedAt = dependencies.now().toISOString();
  const unknown = (url: string, summary: string): ScreenResult => ({
    score: null,
    evidence: { source: "unknown", url, observedAt, summary, findings: [] },
  });
  let source = "";
  try {
    const url = validatePublicUrl(input);
    if (!isBusinessResearchHost(url))
      return unknown(
        "",
        "This source does not support automated homepage checks.",
      );
    url.hash = "";
    url.search = "";
    source = url.href;
    const signal = AbortSignal.timeout(6500);
    const policy = dependencies.policy(signal);
    const page = await dependencies.fetch(source, {
      signal,
      bytes: 300_000,
      timeout: 5500,
      redirects: 2,
      beforeRequest: async (url) => {
        if (!isBusinessResearchHost(url))
          throw new Error("Unsupported source.");
        await policy.authorize(url);
      },
    });
    const html = page.bytes.toString("utf8");
    if (
      page.status !== 200 ||
      !["text/html", "application/xhtml+xml"].includes(page.type) ||
      !/<(?:html|head|body|title|meta|div|h1|main|section|form)\b/i.test(
        html,
      ) ||
      /<title[^>]*>\s*(?:just a moment(?:\.{3}|…)?|access denied|checking your browser|verify you are human)\s*<\/title>/i.test(
        html,
      )
    )
      return unknown(
        source,
        "No usable public HTML was returned. Website quality is unknown.",
      );
    return inspectPitchHomepage(page.bytes, page.url, observedAt);
  } catch {
    return unknown(
      source,
      "The public homepage could not be checked within the crawl policy or request budget. Website quality is unknown.",
    );
  }
}

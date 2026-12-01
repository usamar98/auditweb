import { loadBuffer } from "cheerio";
import { safeFetch, validatePublicUrl } from "../lib/intelligence/network";
import { deriveFindings, inspectHtml } from "../lib/intelligence/observations";
import { interpret, pageSpeed } from "../lib/intelligence/providers";
import { defaultRecommendations } from "../lib/intelligence/generate";
import { scoreOpportunity } from "../lib/intelligence/score";
import type { AuditResult } from "../lib/intelligence/types";
import { capturePage, prepareCapture, type CaptureInput } from "./capture";
import { crawlPolicy } from "./policy";

export interface AuditJob {
  id: string;
  lease: string;
  url: string;
  services: string[];
  businessName?: string;
  industry?: string;
  limited?: boolean;
  allowAI?: boolean;
  allowPageSpeed?: boolean;
  allowCapture?: boolean;
}
export async function analyze(
  job: AuditJob,
  replay?: (input: CaptureInput) => Promise<void>,
): Promise<{ result: AuditResult; screenshot?: string }> {
  const signal = AbortSignal.timeout(100000);
  const policy = crawlPolicy(signal);
  const initial = validatePublicUrl(job.url);
  const page = await safeFetch(initial.href, {
    ...policy.options,
    timeout: 15000,
  });
  if (page.status < 200 || page.status >= 300)
    throw new Error("Website responded with HTTP " + page.status + ".");
  if (!["text/html", "application/xhtml+xml"].includes(page.type))
    throw new Error("The destination did not return a supported HTML page.");
  const { raw, internal, imageSamples, markup } = inspectHtml(
    page.bytes,
    page.url,
  );
  if (
    /just a moment|attention required|checking your browser|verify you are human/i.test(
      raw.title,
    ) &&
    /captcha|cloudflare|challenge-platform|human verification/i.test(markup)
  )
    throw new Error(
      "The website requires human verification and cannot be analyzed.",
    );
  const observedAt = new Date().toISOString();
  raw.robots = "Crawling permitted for the requested page";
  const usage: AuditResult["usage"] = [];
  const limitations = [
    "Observations cover the requested page and a limited sample of internal links. Dynamically injected content may be missing.",
  ];
  const tasks: Promise<void>[] = [];
  const origin = new URL(page.url).origin;
  const robots = await policy.authorize(new URL(page.url));
  const sitemap =
    robots.getSitemaps().find((address) => {
      try {
        return new URL(address).origin === origin;
      } catch {
        return false;
      }
    }) ?? origin + "/sitemap.xml";
  tasks.push(
    (async () => {
      try {
        const file = await safeFetch(sitemap, {
          ...policy.options,
          bytes: 200_000,
          timeout: 4000,
        });
        if (file.status === 404 || file.status === 410)
          raw.sitemap = "No sitemap at the checked URL";
        else if (
          file.status === 200 &&
          ["urlset", "sitemapindex"].includes(
            loadBuffer(file.bytes, { xml: true })
              .root()
              .children()
              .first()
              .prop("tagName")
              ?.toLowerCase() ?? "",
          )
        )
          raw.sitemap = "XML sitemap observed";
        else raw.sitemap = "Could not verify an XML sitemap";
      } catch {
        raw.sitemap = "Could not verify an XML sitemap";
      }
    })(),
  );
  tasks.push(
    (async () => {
      for (const target of internal) {
        if (/[?]|\/logout\b|\/signout\b|\/remove\b|\/delete\b/i.test(target))
          continue;
        try {
          const response = await safeFetch(target, {
            ...policy.options,
            method: "HEAD",
            timeout: 3000,
          });
          raw.checkedLinks.push({ url: target, status: response.status });
        } catch {
          /* Timeouts do not establish a broken link. */
        }
      }
    })(),
  );
  const full = !job.limited;
  if (full)
    tasks.push(
      (async () => {
        raw.sampledImages = [];
        for (const imageUrl of imageSamples) {
          try {
            const r = await safeFetch(imageUrl, {
              ...policy.options,
              method: "HEAD",
              timeout: 3000,
            });
            if (
              r.status === 200 &&
              r.type.startsWith("image/") &&
              r.declaredBytes != null
            )
              raw.sampledImages.push({
                url: r.url,
                declaredBytes: r.declaredBytes,
              });
          } catch {
            /* A missing content length or failed HEAD request cannot establish image weight. */
          }
        }
      })(),
    );
  if (full && job.allowPageSpeed !== false && process.env.PAGESPEED_API_KEY) {
    for (const strategy of ["mobile", "desktop"] as const)
      tasks.push(
        pageSpeed(page.url, strategy, usage, signal)
          .then((measure) => {
            raw.performance[strategy] = measure;
          })
          .catch(() => {
            limitations.push(
              "PageSpeed did not return a " + strategy + " measurement.",
            );
          }),
      );
  } else
    limitations.push(
      "PageSpeed measurements were not collected for this audit.",
    );
  let screenshot: string | undefined;
  if (full && job.allowCapture !== false && replay) {
    tasks.push(prepareCapture(page.url, markup, policy.options).then(replay));
  } else if (
    full &&
    job.allowCapture !== false &&
    process.env.BROWSER_CAPTURE_URL &&
    process.env.BROWSER_CAPTURE_TOKEN
  ) {
    tasks.push(
      capturePage(page.url, markup, policy.options)
        .then((out) => {
          raw.rendered = out.rendered;
          screenshot = out.screenshot;
          usage.push({
            provider: "browser",
            operation: "mobile_capture",
            units: 1,
          });
          limitations.push(
            "Mobile capture replays static HTML and a bounded set of same-origin assets with website scripts disabled.",
          );
        })
        .catch(() => {
          limitations.push("The isolated browser could not capture this page.");
        }),
    );
  } else
    limitations.push("A rendered screenshot was not collected for this audit.");
  await Promise.all(tasks);
  const findings = deriveFindings(raw, page.url);
  const tags = raw.technologyEvidence.filter(
    (t) => t.name === "Google Ads tag" || t.name === "Meta Pixel",
  );
  const advertising: AuditResult["advertising"] = {
    status: tags.length
      ? "Advertising technology detected"
      : "Advertising activity unknown",
    source: tags.length
      ? tags.map((t) => t.name + " (" + t.evidence + ")").join(", ")
      : "No verified evidence of active advertising was supplied.",
    observedAt,
    confidence: tags.length ? "high" : "low",
  };
  const businessName =
    job.businessName?.slice(0, 160) || new URL(page.url).hostname;
  const recommendations =
    full && job.allowAI !== false
      ? await interpret(findings, businessName, usage, limitations, signal)
      : defaultRecommendations(findings, businessName);
  return {
    result: {
      version: "audit-v1",
      url: page.url,
      observedAt,
      raw,
      findings,
      technologies: raw.technologyEvidence,
      advertising,
      score: scoreOpportunity(findings, job.services ?? [], advertising.status),
      recommendations,
      usage,
      limitations,
    },
    screenshot,
  };
}

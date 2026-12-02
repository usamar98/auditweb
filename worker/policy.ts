import robotsParser from "robots-parser";
import { safeFetch, type SafeOptions } from "../lib/intelligence/network";

export function crawlPolicy(
  signal: AbortSignal,
  beforeRobotsRequest?: SafeOptions["beforeRequest"],
) {
  const rules = new Map<string, Promise<ReturnType<typeof robotsParser>>>();
  async function get(origin: string) {
    const url = origin + "/robots.txt";
    const response = await safeFetch(url, {
      bytes: 256_000,
      timeout: 5000,
      signal,
      beforeRequest: beforeRobotsRequest,
    });
    if (response.status === 404 || response.status === 410)
      return robotsParser(url, "");
    if (response.status !== 200)
      throw new Error("The website did not permit a robots policy check.");
    if (response.type.includes("html"))
      throw new Error("The website returned an unreadable robots policy.");
    const source = response.bytes.toString("utf8");
    if (/<html[\s>]/i.test(source.slice(0, 200)))
      throw new Error("The website returned an unreadable robots policy.");
    return robotsParser(url, source);
  }
  async function authorize(url: URL) {
    let rule = rules.get(url.origin);
    if (!rule) {
      rule = get(url.origin);
      rules.set(url.origin, rule);
    }
    const policy = await rule;
    if (policy.isAllowed(url.href, "PitchAuditBot") === false)
      throw new Error("The website’s robots policy excludes this page.");
    const delay = policy.getCrawlDelay("PitchAuditBot");
    if (delay && delay > 0)
      throw new Error(
        "This website requires delayed crawling. The scan was skipped.",
      );
    return policy;
  }
  return {
    authorize,
    options: {
      signal,
      beforeRequest: async (url: URL) => {
        await authorize(url);
      },
    },
  };
}

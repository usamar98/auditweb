import assert from "node:assert/strict";
import { load } from "cheerio";

// Fetch a production build with JavaScript disabled. A local origin lets release
// checks exercise that exact build before the public domain receives it.
const origin = new URL(process.argv[2] || "https://sitetopitch.com").origin;
const canonicalOrigin = "https://sitetopitch.com";
async function get(path) {
  const response = await fetch(new URL(path, origin), {
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
    headers: { "user-agent": "SiteToPitch-SEO-Check/1.0" },
  });
  assert.equal(response.status, 200, path + " must return HTTP 200 directly");
  return response;
}

const robots = await (await get("/robots.txt")).text();
assert.match(
  robots,
  /^Sitemap: https:\/\/sitetopitch\.com\/sitemap\.xml\s*$/im,
);
assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/im);
const xml = load(await (await get("/sitemap.xml")).text(), { xml: true });
const urls = xml("urlset > url > loc")
  .map((_, loc) => xml(loc).text())
  .get();
assert.equal(new Set(urls).size, urls.length, "Duplicate URL in sitemap");
assert.ok(urls.includes(canonicalOrigin + "/"), "Missing homepage in sitemap");

const linkedPages = new Map();
const titles = new Set();
const descriptions = new Set();
for (const url of urls) {
  const parsed = new URL(url);
  assert.equal(
    parsed.origin,
    canonicalOrigin,
    "Sitemap contains a different host",
  );
  assert.doesNotMatch(
    parsed.pathname,
    /^\/(?:p|dashboard|admin|api|auth|login|register|onboarding|reset-password|forgot-password)(?:\/|$)/,
  );
  const response = await get(parsed.pathname);
  const $ = load(await response.text());
  assert.equal($('link[rel="canonical"]').length, 1, url + " canonical count");
  const canonical = $('link[rel="canonical"]').attr("href");
  const socialUrl = $('meta[property="og:url"]').attr("content");
  assert.equal(new URL(canonical).href, url, url + " canonical");
  assert.equal(new URL(socialUrl).href, url, url + " social URL");
  assert.equal(
    $('meta[property="og:site_name"]').attr("content"),
    "SiteToPitch",
    url + " site name",
  );
  const robotsDirectives = $('meta[name="robots"],meta[name="googlebot"]')
    .map((_, tag) => $(tag).attr("content"))
    .get();
  assert.doesNotMatch(
    [response.headers.get("x-robots-tag"), ...robotsDirectives].join(" "),
    /\b(?:noindex|none)\b/i,
    url,
  );
  const title = $("title").first().text();
  const description = $('meta[name="description"]').attr("content");
  assert.ok(
    title.includes("SiteToPitch") && !titles.has(title),
    url + " needs its own branded title",
  );
  assert.ok(
    description && !descriptions.has(description),
    url + " needs its own description",
  );
  titles.add(title);
  descriptions.add(description);
  assert.equal($("h1").length, 1, url + " needs a single visible main heading");
  const internal = [];
  for (const el of $("a[href]").toArray()) {
    const target = new URL($(el).attr("href"), url);
    if (target.origin === canonicalOrigin)
      internal.push(target.origin + target.pathname);
  }
  linkedPages.set(url, internal);
  if (parsed.pathname === "/") {
    const nodes = $('script[type="application/ld+json"]')
      .toArray()
      .flatMap((tag) => {
        const data = JSON.parse($(tag).text());
        return data["@graph"] || data;
      });
    for (const type of ["WebSite", "SoftwareApplication"]) {
      assert.ok(
        nodes.some(
          (node) => node["@type"] === type && node.name === "SiteToPitch",
        ),
        "Missing branded " + type,
      );
    }
  }
}

const reachable = new Set([canonicalOrigin + "/"]);
for (const url of reachable) {
  for (const link of linkedPages.get(url) || []) reachable.add(link);
}
for (const url of urls)
  assert.ok(reachable.has(url), "No crawlable link path from home to " + url);
for (const path of ["/login", "/register", "/p/seo-visibility-check"]) {
  const $ = load(await (await get(path)).text());
  assert.match(
    $('meta[name="robots"]').attr("content") || "",
    /\bnoindex\b/i,
    path,
  );
}
console.log(
  "Verified " +
    urls.length +
    " crawlable pages, canonical URLs, unique metadata, homepage schema and private-page exclusions at " +
    origin,
);

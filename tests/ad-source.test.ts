import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  adSearchConfigured,
  parseAdEngine,
  searchAdEngine,
} from "../lib/agency/ad-source";
import { resolveAdLocation } from "../lib/agency/ad-location";
import { searchAdPlatforms } from "../lib/agency/ad-discovery";
import type { SearchAdPlatform } from "../lib/agency/ad-search-types";

const observed = "2026-12-03 11:10:09 +00:00";
const now = Date.parse("2026-12-03T11:11:00Z");
const source = "https://www.google.com/search?q=roofers+Austin&uule=fixture";
const searchSources = {
  google: source,
  bing: "https://www.bing.com/search?q=roofers+Austin",
  yahoo: "https://search.yahoo.com/search?p=roofers+Austin",
};
const ad = {
  type: "paid",
  domain: "www.roofco.example.com",
  title: "Roof repair quotes",
  website_name: "RoofCo",
  description: "Book a roof inspection.",
  url: "https://roofco.example.com/quotes?service=roof&utm_source=google",
};
function page(items: unknown[], stamp = observed, url = source) {
  return {
    status_code: 20000,
    tasks: [
      {
        status_code: 20000,
        result: [{ check_url: url, datetime: stamp, items }],
      },
    ],
  };
}
function parseSponsoredAds(payload: unknown, time: number) {
  return parseAdEngine("google", payload, time).ads;
}

test("only paid items become observed ads, with the dated search source and exact direct destination", () => {
  const rows = parseSponsoredAds(
    page([
      { ...ad, type: "organic" },
      { ...ad, type: "local_pack" },
      { ...ad, checks: ["is_malicious"] },
      { ...ad, url: "https://www.google.com/aclk?a=example" },
      ad,
      {
        ...ad,
        domain: "another.example.com",
        website_name: null,
        url: "https://www.googleadservices.com/pagead/aclk?ai=fixture",
      },
      {
        ...ad,
        domain: "elsewhere.example.com",
        url: "https://unrelated.example.com/lead",
      },
    ]),
    now,
  );
  assert.equal(rows.length, 3);
  const [first, second, third] = rows;
  assert.equal(first.business, "RoofCo");
  assert.equal(first.platform, "google");
  assert.equal(first.domain, "roofco.example.com");
  assert.match(first.copy, /inspection/);
  assert.equal(first.observedAt, "2026-12-03T11:10:09.000Z");
  assert.equal(first.sourceUrl, source);
  assert.equal(
    first.landingUrl,
    "https://roofco.example.com/quotes?service=roof",
  );
  assert.equal(first.adUrlKind, "destination");
  const previousGoogleId = createHash("sha256")
    .update(
      [first.domain, ad.title, ad.description, first.landingUrl].join("\n"),
    )
    .digest("hex");
  assert.equal(first.id, previousGoogleId);
  assert.equal(second.business, "another.example.com");
  assert.equal(second.adUrlKind, "sponsored");
  assert.equal(second.landingUrl, null);
  assert.equal(third.landingUrl, null);
  assert.equal(third.adUrl, null);
  assert.deepEqual(
    parseSponsoredAds(page([{ ...ad, type: "organic" }]), now),
    [],
  );
});

test("a sponsored click with an explicit advertiser destination can be inspected without requesting the click", () => {
  const click = new URL("https://www.google.com/aclk");
  click.searchParams.set(
    "adurl",
    "https://roofco.example.com/offers?city=austin",
  );
  const [row] = parseSponsoredAds(page([{ ...ad, url: click.href }]), now);
  assert.equal(row.adUrlKind, "sponsored");
  assert.equal(row.adUrl, click.href);
  assert.equal(row.landingUrl, "https://roofco.example.com/offers?city=austin");
  click.searchParams.set("adurl", "https://unrelated.example.com/offers");
  assert.equal(
    parseSponsoredAds(page([{ ...ad, url: click.href }]), now)[0].landingUrl,
    null,
  );
  click.searchParams.set(
    "adurl",
    "https://roofco.example.com/redirect?target=https://127.0.0.1",
  );
  assert.equal(
    parseSponsoredAds(page([{ ...ad, url: click.href }]), now)[0].landingUrl,
    null,
  );
});

test("provider failures, stale observations and invalid search evidence cannot become a successful search", () => {
  for (const invalid of [
    {},
    { status_code: 20000, tasks: [{ status_code: 40200, result: null }] },
    page([ad], "2026-10-01T00:00:00Z"),
    page([ad], "unavailable"),
    page([ad], observed, "https://www.google.com/aclk?q=roofing"),
    page([ad], observed, "https://127.0.0.1/search?q=roofing"),
  ])
    assert.throws(() => parseSponsoredAds(invalid, now), /provider/);
  assert.deepEqual(
    parseSponsoredAds(
      { status_code: 20000, tasks: [{ status_code: 40102, result: null }] },
      now,
    ),
    [],
  );
});

test("each engine targets city coordinates or a named state, including abbreviated input", async (t) => {
  const env = {
    DATAFORSEO_ADS_ENABLED: "true",
    DATAFORSEO_LOGIN: "fixture",
    DATAFORSEO_PASSWORD: "fixture-secret",
  };
  const before = Object.fromEntries(
    Object.keys(env).map((k) => [k, process.env[k]]),
  );
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, env);
  assert.equal(adSearchConfigured(), true);
  const input = { city: "Austin, TX", country: "US", niche: "roof repairs" };
  await assert.rejects(resolveAdLocation("Austin", "US", "city"), /Austin, TX/);
  await assert.rejects(
    resolveAdLocation("Austin, TX, Other", "US", "city"),
    /country separately/,
  );
  const city = await resolveAdLocation(input.city, input.country);
  const state = await resolveAdLocation("TX", input.country, "state");
  assert.equal(state.kind, "state");
  assert.equal(city.label, "Austin, TX, US");
  let requests = 0;
  for (const platform of ["google", "bing", "yahoo"] as const) {
    const fake: typeof fetch = async (url, init) => {
      requests++;
      assert.equal(
        String(url),
        "https://api.dataforseo.com/v3/serp/" +
          platform +
          "/organic/live/advanced",
      );
      assert.equal(init?.redirect, "error");
      const tasks = JSON.parse(String(init?.body));
      assert.equal(tasks.length, 1);
      assert.equal(tasks[0].depth, 10);
      assert.equal(tasks[0].keyword, "roof repairs Austin");
      assert.equal(tasks[0].location_name, undefined);
      assert.match(
        tasks[0].location_coordinate,
        platform === "bing" ? /^30\.\d+,-97\.\d+$/ : /^30\.\d+,-97\.\d+,200$/,
      );
      return Response.json(
        page([ad], new Date().toISOString(), searchSources[platform]),
      );
    };
    const result = await searchAdEngine(platform, input, city, fake);
    await searchAdEngine(platform, { niche: "dentists", country: "BR", city: "São Paulo" },
      await resolveAdLocation("São Paulo", "BR"), async (_url, init) => {
        const [task] = JSON.parse(String(init?.body));
        assert.equal(task.language_code, "pt");
        assert.equal(task.keyword, "dentista São Paulo");
        return Response.json(page([ad], new Date().toISOString(), searchSources[platform]));
      });
    assert.equal(result.ads[0]?.platform, platform);
    assert.equal(result.ads[0]?.adUrlKind, "destination");
    await searchAdEngine(
      platform,
      { ...input, city: "TX" },
      state,
      async (_url, init) => {
        requests++;
        const [task] = JSON.parse(String(init?.body));
        assert.equal(task.keyword, "roof repairs Texas");
        assert.equal(task.location_name, "Texas,United States");
        assert.equal(task.location_coordinate, undefined);
        return Response.json(
          page([], new Date().toISOString(), searchSources[platform]),
        );
      },
    );
  }
  // Geographic coverage is engine-specific. Never broaden a missing regional target.
  t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL) => {
    assert.match(String(url), /\/serp\/google\/organic\/live\/advanced$/);
    return Response.json(
      page([], new Date().toISOString(), searchSources.google),
    );
  });
  const limited = await searchAdPlatforms(input, {
    ...state,
    engines: ["google"],
  });
  assert.equal(limited.requests, 1);
  assert.deepEqual(
    limited.sources.map((s) => [s.platform, s.status]),
    [
      ["google", "ok"],
      ["bing", "skipped"],
      ["yahoo", "skipped"],
      ["transparency", "skipped"],
    ],
  );
  process.env.DATAFORSEO_ADS_ENABLED = "false";
  await assert.rejects(
    searchAdEngine("bing", input, city, () =>
      assert.fail("Disabled provider called"),
    ),
    /configured/,
  );
  assert.equal(requests, 6);
});

test("Yahoo Microsoft click links use the advertiser breadcrumb and an explicit matching destination", () => {
  const destination = "https://roofco.example.com/quote?msclkid=123";
  const click = new URL("https://www.bing.com/aclick");
  click.searchParams.set(
    "u",
    Buffer.from(encodeURIComponent(destination)).toString("base64url"),
  );
  const yahooAd = {
    ...ad,
    domain: "www.bing.com",
    breadcrumb: "roofco.example.com",
    url: click.href,
  };
  const yahooPage = (items: unknown[]) =>
    page(items, observed, "https://uk.search.yahoo.com/search?p=roofers");
  const [row] = parseAdEngine("yahoo", yahooPage([yahooAd]), now).ads;
  assert.equal(row.platform, "yahoo");
  assert.equal(row.domain, "roofco.example.com");
  assert.equal(row.adUrlKind, "sponsored");
  assert.equal(row.adUrl, click.href);
  assert.equal(row.landingUrl, "https://roofco.example.com/quote");
  const [mismatch] = parseAdEngine(
    "yahoo",
    yahooPage([{ ...yahooAd, breadcrumb: "other.example.com" }]),
    now,
  ).ads;
  assert.equal(mismatch.landingUrl, null);
  assert.deepEqual(
    parseAdEngine("yahoo", yahooPage([{ ...yahooAd, breadcrumb: null }]), now)
      .ads,
    [],
  );
});

test("only verified public advertiser domains from organic items seed the archive", () => {
  const items = [
    { ...ad, type: "organic" },
    {
      ...ad,
      type: "organic",
      domain: "yelp.com",
      url: "https://www.yelp.com/search",
    },
    {
      ...ad,
      type: "organic",
      domain: "facebook.com",
      url: "https://www.facebook.com/roofer",
    },
    { ...ad, type: "organic", domain: "other.example.com" },
    { ...ad, type: "local_pack" },
    { ...ad, type: "organic", checks: ["is_malicious"] },
  ];
  for (const platform of ["google", "bing", "yahoo"] as const) {
    const result = parseAdEngine(
      platform,
      page(items, observed, searchSources[platform]),
      now,
    );
    assert.deepEqual(result.ads, []);
    assert.deepEqual(result.candidateDomains, ["roofco.example.com"]);
  }
});

test("each placement must link to dated evidence on the correct search source", () => {
  const invalid: [SearchAdPlatform, string][] = [
    ["yahoo", searchSources.bing],
    ["bing", "https://bing.com.unrelated.example/search?q=test"],
    ["yahoo", "https://untrusted.search.yahoo.com/search?p=test"],
    ["bing", "https://www.bing.com/aclick?q=test"],
  ];
  for (const [platform, url] of invalid)
    assert.throws(
      () => parseAdEngine(platform, page([ad], observed, url), now),
      /provider/,
    );
});

test("a usable sponsored link wins over an earlier incomplete result for that advertiser", () => {
  const incomplete = {
    ...ad,
    url: "https://www.bing.com/aclick?ld=" + "a".repeat(2048),
  };
  const usable = { ...ad, url: "https://www.bing.com/aclick?ld=opaque" };
  const bing = (items: unknown[]) =>
    parseAdEngine("bing", page(items, observed, searchSources.bing), now).ads;
  assert.equal(bing([incomplete])[0]?.adUrl, null);
  const [row] = bing([incomplete, usable]);
  assert.equal(row.adUrl, usable.url);
  assert.equal(row.sourceUrl, searchSources.bing);
  assert.equal(row.landingUrl, null);
});

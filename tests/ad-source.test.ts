import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adSearchConfigured,
  parseSponsoredAds,
  resolveAdCity,
  searchSponsoredAds,
} from "../lib/agency/ad-source";

const observed = "2026-12-03 11:10:09 +00:00";
const now = Date.parse("2026-12-03T11:11:00Z");
const source = "https://www.google.com/search?q=roofers+Austin&uule=fixture";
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
  assert.equal(first.domain, "roofco.example.com");
  assert.match(first.copy, /inspection/);
  assert.equal(first.observedAt, "2026-12-03T11:10:09.000Z");
  assert.equal(first.sourceUrl, source);
  assert.equal(
    first.landingUrl,
    "https://roofco.example.com/quotes?service=roof",
  );
  assert.equal(first.adUrlKind, "destination");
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

test("a single enabled Live SERP uses city coordinates; ambiguous cities require the region", async (t) => {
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
  await assert.rejects(resolveAdCity("Austin", "US"), /Austin, TX/);
  await assert.rejects(
    resolveAdCity("Austin, TX, Other", "US"),
    /country separately/,
  );
  const city = await resolveAdCity(input.city, input.country);
  assert.equal(city.label, "Austin, TX, US");
  let requests = 0;
  const fake: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(
      String(url),
      "https://api.dataforseo.com/v3/serp/google/organic/live/advanced",
    );
    assert.equal(init?.redirect, "error");
    const tasks = JSON.parse(String(init?.body));
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].depth, 10);
    assert.equal(tasks[0].keyword, "roof repairs Austin");
    assert.match(tasks[0].location_coordinate, /^30\.\d+,-97\.\d+,200$/);
    return Response.json(page([ad], new Date().toISOString()));
  };
  assert.equal((await searchSponsoredAds(input, city, fake)).length, 1);
  process.env.DATAFORSEO_ADS_ENABLED = "false";
  await assert.rejects(searchSponsoredAds(input, city, fake), /configured/);
  assert.equal(requests, 1);
});

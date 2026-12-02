import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { searchAdTransparency } from "../lib/agency/ad-transparency";

const domain = "roofco.example.com";
const observedAt = "2026-12-03T12:00:00Z";
const advertiser = "AR13752565271262920705";
const center = {
  kind: "city",
  cityName: "Austin",
  label: "Austin, TX, US",
  latitude: 30.267153,
  longitude: -97.74306,
} as const;

function creative(id: string, shown: string) {
  return {
    type: "ads_search",
    title: "RoofCo Ltd",
    advertiser_id: advertiser,
    creative_id: id,
    url: `https://adstransparency.google.com/advertiser/${advertiser}/creative/${id}?region=US`,
    format: "image",
    preview_url: "https://preview.example.com/ad",
    first_shown: "2026-10-01 00:00:00 +00:00",
    last_shown: shown,
  };
}

function response(items: unknown[] | null, date = observedAt) {
  return {
    status_code: 20000,
    tasks: [
      {
        data: { target: domain },
        status_code: 20000,
        result: [{ datetime: date, check_url: null, items }],
      },
    ],
  };
}

function configure(t: TestContext) {
  t.mock.method(Date, "now", () => Date.parse(observedAt));
  const values = {
    DATAFORSEO_ADS_ENABLED: "true",
    DATAFORSEO_LOGIN: "fixture",
    DATAFORSEO_PASSWORD: "fixture",
  };
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

test("country-scoped archive lookup returns an actual recent creative and its display date", async (t) => {
  configure(t);
  const recent = creative("CR200", "2026-12-01 08:35:00 +00:00");
  const older = creative("CR100", "2026-11-14 11:00:00 +00:00");
  let calls = 0;
  const request: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(
      String(url),
      "https://api.dataforseo.com/v3/serp/google/ads_search/live/advanced",
    );
    assert.deepEqual(JSON.parse(String(init?.body)), [
      {
        target: domain,
        location_coordinate: "30.267153,-97.743060",
        date_from: "2026-11-03",
        date_to: "2026-12-03",
        depth: 40,
      },
    ]);
    return Response.json(response([recent, older]));
  };
  const [ad] = await searchAdTransparency(domain, "US", center, request);
  assert.equal(calls, 1);
  assert.equal(ad.platform, "transparency");
  assert.equal(ad.domain, domain);
  assert.equal(ad.business, "RoofCo Ltd");
  assert.equal(ad.lastShown, "2026-12-01T08:35:00.000Z");
  assert.equal(ad.observedAt, "2026-12-03T12:00:00.000Z");
  assert.equal(ad.adUrl, recent.url);
  assert.equal(ad.adUrlKind, "creative");
  assert.equal(ad.sourceUrl, recent.url);
  assert.equal(ad.landingUrl, null);
  assert.equal(ad.headline, "");
  assert.equal(ad.copy, "");
});

test("archive creative links and dates must agree with the advertiser, region and search window", async (t) => {
  configure(t);
  const ad = creative("CR200", "2026-12-01T08:35:00Z");
  const invalid = [
    { ...ad, type: "organic" },
    { ...ad, url: ad.url.replace("google.com", "google.com.example.org") },
    { ...ad, url: ad.url.replace(advertiser, "AR999") },
    { ...ad, url: ad.url.replace("CR200", "CR201") },
    { ...ad, url: ad.url.replace("region=US", "region=GB") },
    { ...ad, last_shown: "2026-10-31T00:00:00Z" },
    { ...ad, last_shown: "2026-12-04T00:00:00Z" },
    { ...ad, first_shown: "2026-12-02T00:00:00Z" },
    { ...ad, last_shown: "invalid" },
  ];
  assert.deepEqual(
    await searchAdTransparency(domain, "US", center, async () =>
      Response.json(response(invalid)),
    ),
    [],
  );
});

test("state searches match recent archive creatives at country scope", async (t) => {
  configure(t);
  const texas = {
    kind: "state",
    label: "Texas, US",
    stateName: "Texas",
    locationName: "Texas,United States",
    country: "US",
    countryName: "United States",
    locationCode: 21176,
    engines: ["google", "bing", "yahoo"],
  } as const;
  const request: typeof fetch = async (_url, init) => {
    const [task] = JSON.parse(String(init?.body));
    assert.equal(task.location_name, "United States");
    assert.equal(task.location_coordinate, undefined);
    return Response.json(response([creative("CR200", "2026-12-01T08:35:00Z")]));
  };
  const [ad] = await searchAdTransparency(domain, "US", texas, request);
  assert.equal(ad.platform, "transparency");
  await assert.rejects(
    searchAdTransparency(domain, "CA", texas, () => {
      assert.fail("A mismatched country must not trigger a paid lookup");
    }),
    /valid advertiser domain and location/,
  );
});

test("empty archive data is distinct from a provider failure or mismatched domain", async (t) => {
  configure(t);
  for (const payload of [
    response(null),
    { status_code: 20000, tasks: [{ status_code: 40102, result: null }] },
  ]) {
    assert.deepEqual(
      await searchAdTransparency(domain, "US", center, async () =>
        Response.json(payload),
      ),
      [],
    );
  }
  const mismatch = response([]);
  mismatch.tasks[0].data.target = "another.example.com";
  for (const payload of [
    {},
    { status_code: 20000, tasks: [{ status_code: 40200, result: null }] },
    response([], "2026-10-01 00:00:00 +00:00"),
    mismatch,
  ]) {
    await assert.rejects(
      searchAdTransparency(domain, "US", center, async () =>
        Response.json(payload),
      ),
      /could not complete/,
    );
  }
});

test("invalid city coordinates are rejected before calling the archive", async () => {
  for (const point of [
    { latitude: 95, longitude: 50 },
    { latitude: 0, longitude: Infinity },
  ]) {
    await assert.rejects(
      searchAdTransparency(domain, "US", { ...center, ...point }, async () => {
        assert.fail("Invalid coordinates must not generate a paid request.");
      }),
      /valid advertiser domain and location/,
    );
  }
});

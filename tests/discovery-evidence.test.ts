import test from "node:test";
import assert from "node:assert/strict";
import {
  discoveryQuerySchema,
  opportunitySchema,
} from "../lib/discovery/types";
import { directoryListing, searchOpenSources } from "../lib/server/discovery";
import {
  homepageEvidence,
  rankOpportunities,
} from "../lib/server/discovery-evidence";
import { osmListing, resolveCity } from "../lib/server/discovery-open-map";
import {
  matchesOverture,
  overtureListing,
} from "../lib/server/discovery-overture";

const query = discoveryQuerySchema.parse({
  industry: "Roofing",
  city: "Austin, TX",
});
const timestamp = "2026-12-01T00:00:00.000Z";
const listing = (url: string | null) =>
  directoryListing(
    {
      title: "Example Roofing",
      category: "Roofing contractor",
      address: "Austin, TX",
      place_id: "ChIJexample",
      url,
      rating: { value: 4.6, votes_count: 17 },
    },
    query,
    timestamp,
  );

test("sparse markets use the second source while preserving empty and outage distinctions", async () => {
  const empty = async () => [];
  const fail = async () => {
    throw new Error("Directory unavailable");
  };
  const hit = async () => [listing(null)!];
  assert.equal((await searchOpenSources(hit, fail)).provider, "overture");
  assert.equal((await searchOpenSources(empty, hit)).provider, "openstreetmap");
  assert.equal((await searchOpenSources(fail, hit)).rows.length, 1);
  assert.deepEqual(await searchOpenSources(empty, fail), {
    provider: "overture",
    rows: [],
  });
  await assert.rejects(searchOpenSources(fail, fail), /Directory unavailable/);
});

test("directory preserves absent sites and social-only URLs with dated evidence", () => {
  const noWebsite = listing(null)!;
  assert.equal(noWebsite.websiteStatus, "not_listed");
  assert.equal(noWebsite.url, null);
  assert.equal(noWebsite.priority, "review");
  assert.equal(noWebsite.evidence[0].url, noWebsite.sourceUrl);
  assert.match(noWebsite.evidence[0].detail, /source record/);
  assert.equal(noWebsite.reviewCount, 17);
  const social = listing("https://m.facebook.com/example")!;
  assert.equal(social.websiteStatus, "social_only");
  assert.equal(social.url, null);
  assert.equal(social.socialUrl, "https://m.facebook.com/example");
  assert.equal(listing("http://localhost"), null);
  assert.equal(
    listing("https://facebook.com.example.org")!.websiteStatus,
    "website",
  );
  assert.equal(opportunitySchema.safeParse(social).success, true);
});

test("only directly observed presentation checks change the ranking", () => {
  const website = listing("https://example.org")!;
  assert.equal(website.priority, "review");
  const checked = homepageEvidence(
    website,
    Buffer.from(
      "<html><body><form><input name='example'></form></body></html>",
    ),
    website.url!,
    timestamp,
  );
  assert.equal(checked.priority, "high");
  assert.equal(checked.evidence[0].url, "https://example.org/");
  assert.ok(
    checked.evidence.some((e) => e.label === "Form fields need labels"),
  );
  assert.ok(checked.evidence.every((e) => e.checkedAt === timestamp));
  const ordinary = homepageEvidence(
    website,
    Buffer.from(
      '<title>Business</title><meta name="viewport" content="width=device-width">',
    ),
    website.url!,
    timestamp,
  );
  assert.equal(ordinary.priority, website.priority);
  assert.deepEqual(ordinary.evidence, website.evidence);
  assert.equal(ordinary.pageSignals?.viewport,true);
  assert.equal(ordinary.pageSignals?.checkedAt,timestamp);
  assert.equal(rankOpportunities([ordinary, checked])[0], checked);
});

test("open-map results keep their source ID and do not infer ratings", () => {
  const row = osmListing(
    {
      type: "node",
      id: 1234,
      tags: {
        name: "Example Roofing",
        "contact:instagram": "@exampleowners",
        "addr:city": "Austin",
      },
    },
    query,
    "Austin, TX, US",
    timestamp,
  )!;
  assert.equal(row.id, "openstreetmap:node/1234");
  assert.equal(row.sourceUrl, "https://www.openstreetmap.org/node/1234");
  assert.equal(row.websiteStatus, "social_only");
  assert.equal(row.rating, null);
  assert.equal(
    osmListing(
      { type: "node", id: 1234, tags: { name: "Example", disused: "yes" } },
      query,
      "Austin",
      timestamp,
    ),
    null,
  );
});

test("city resolution honours the country and optional state, without an external geocoder", async () => {
  const texas = await resolveCity(query);
  const minnesota = await resolveCity({ ...query, city: "Austin, MN" });
  assert.equal(texas.label, "Austin, TX, US");
  assert.notEqual(texas.longitude, minnesota.longitude);
  await assert.rejects(
    resolveCity({ ...query, city: "Austin, ZZ" }),
    /City not found/,
  );
  await assert.rejects(
    resolveCity({ ...query, country: "PK" }),
    /City not found/,
  );
});

test("Overture requires a category match and a confident current listing, with a traceable record", () => {
  const props = {
    id: "123abc45-example",
    "@name": "Example Roofing",
    taxonomy: '{"primary":"roofing","hierarchy":["home_service","roofing"]}',
    confidence: 0.92,
    socials: '["https://www.facebook.com/example"]',
    addresses:
      '[{"country":"US","locality":"Austin","freeform":"Example Street"}]',
  };
  assert.ok(matchesOverture(props, new Set(["roofing"])));
  assert.equal(matchesOverture(props, new Set(["restaurant"])), false);
  const city = { longitude: -97.7, latitude: 30.2, label: "Austin, TX, US" };
  const result = (changes: Record<string, string | number> = {}) =>
    overtureListing(
      { ...props, ...changes },
      query,
      city,
      timestamp,
      -97.7,
      30.2,
      "2026-11-18.0",
    );
  const row = result()!;
  assert.match(row.sourceUrl, /feature=places\.place\.123abc45-example#17\//);
  assert.ok(row.evidence.some((e) => e.detail.includes("2026-11-18")));
  assert.equal(row.websiteStatus, "social_only");
  assert.equal(result({ confidence: 0.1 }), null);
  assert.equal(result({ operating_status: "permanently_closed" }), null);
  assert.equal(result({ addresses: '[{"country":"CA"}]' }), null);
});

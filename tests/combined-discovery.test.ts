import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { groupDiscovery } from "../lib/discovery/combined";
import type { AdSearchCard } from "../lib/agency/ad-search-types";
import type { Opportunity } from "../lib/radar/model";
import { listingOpportunity } from "../lib/server/discovery-evidence";
import {
  buyerMatches,
  discoverBuyers,
  type BuyerResult,
} from "../lib/server/discovery-buyers";
import { HttpError } from "../lib/server/http";

const market = { industry: "Dentists", city: "Leeds", country: "GB" };
const now = new Date().toISOString();
const website = "https://oak.example.org/";
const request = {
  id: randomUUID(),
  workspace_id: null,
  source: "uk-ft",
  external_id: "tender",
  source_url: "https://notice.example.org/tender",
  title: "Website redraw",
  summary: "A new digital service",
  buyer: "Oak Dental Services",
  website,
  industry: null,
  service: "Website design",
  location: "Leeds",
  country: "GB",
  published_at: now,
  verified_at: now,
  deadline: null,
  budget_min: null,
  budget_max: null,
  budget_estimate: 500,
  currency: "GBP",
  budget_status: "source estimate",
  classification: "Public RFP or tender",
  status: "open",
  source_status: "available",
  evidence: "We need a new booking website.",
  business_contact: null,
  created_at: now,
  updated_source_at: now,
} satisfies Opportunity;
const workspace = {
  id: randomUUID(),
  name: "Agency",
  userId: randomUUID(),
  plan: "agency",
  onboarded: true,
  email: "test@example.org",
  preferences: { services: ["Website design"] },
};

test("Radar matches a buyer's city, country and niche, including industry aliases in tenders without a structured industry", () => {
  const matches = buyerMatches(market);
  const brazil = buyerMatches({industry:"Dentists",city:"São Paulo",country:"BR"});
  assert.ok(brazil({...request, buyer:"Clínica odontológica Horizonte", country:"Brasil", location:"Sao Paulo, SP"}));
  assert.ok(!brazil({...request, buyer:"Clínica odontológica Horizonte", country:"Brasil", location:"Rio de Janeiro, RJ"}));
  assert.equal(matches(request), true);
  const other = {
    ...request,
    buyer: "Oak Services",
    country: "United Kingdom",
  };
  assert.equal(matches(other), false);
  assert.equal(matches({ ...other, industry: "Dentistry" }), true);
  assert.equal(
    matches({
      ...other,
      title: "Dental booking redesign",
      location: "Leeds, West Yorkshire",
      country: "UK",
    }),
    true,
  );
  assert.equal(
    matches({ ...other, summary: "A new website for our dental clinic." }),
    true,
  );
  assert.equal(
    matches({ ...other, evidence: "We need a dentist website." }),
    true,
  );
  assert.equal(matches({ ...other, industry: "Accidental damage" }), false);
  for (const changes of [
    { location: "Leedsville" },
    { location: null },
    { location: "London" },
    { country: "US" },
    { country: null },
  ])
    assert.equal(matches({ ...request, ...changes }), false);
  const us = buyerMatches({
    industry: "Roofing",
    city: "New York, NY",
    country: "US",
  });
  assert.equal(
    us({
      ...request,
      buyer: "Example Roofers",
      country: "USA",
      location: "New York City",
    }),
    true,
  );
  assert.equal(
    us({
      ...request,
      buyer: "Example Roofers",
      country: "US",
      location: "New York, MN",
    }),
    false,
  );
  assert.equal(
    us({
      ...request,
      buyer: "Waterproofing Co",
      country: "US",
      location: "New York, NY",
    }),
    false,
  );
});

test("the combined Radar lookup enforces access and filters the full active workspace pool before taking the first page", async (t) => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://radar.example.org",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-key",
  };
  const previous = Object.keys(env).map(
    (key) => [key, process.env[key]] as const,
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const calls: URL[] = [];
  const buckets: string[] = [];
  const imported = {
    ...request,
    id: randomUUID(),
    source: "manual",
    workspace_id: workspace.id,
    website: null,
    verified_at: now,
  };
  const pid = randomUUID();
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      calls.push(url);
      if (url.pathname.endsWith("/limit_request")) {
        buckets.push(JSON.parse(String(init?.body)).bucket);
        return Response.json(true);
      }
      const scope = url.searchParams.get("workspace_id");
      if (url.pathname.endsWith("/radar_workspace_items")) {
        assert.equal(scope, "eq." + workspace.id);
        return Response.json([
          {
            opportunity_id: imported.id,
            saved: true,
            prospect_id: pid,
            prospects: { url: website },
          },
        ]);
      }
      assert.ok(url.pathname.endsWith("/radar_opportunities"));
      assert.equal(url.searchParams.get("status"), "eq.open");
      assert.equal(url.searchParams.get("source_status"), "eq.available");
      if (scope === "eq." + workspace.id) return Response.json([imported]);
      assert.equal(scope, "is.null");
      return Response.json([
        ...Array.from({ length: 25 }, () => ({
          ...request,
          id: randomUUID(),
          location: "York",
        })),
        { ...request, id: randomUUID(), verified_at: "2020-01-01T00:00:00Z" },
        { ...request, id: randomUUID(), deadline: "2020-01-01T00:00:00Z" },
        { ...request, id: randomUUID(), source_status: "unverified" },
        {
          ...request,
          id: randomUUID(),
          classification: "Commercial activity signal",
        },
        request,
      ]);
    },
  );
  await assert.rejects(
    discoverBuyers({ ...workspace, plan: "free" }, market),
    (e) => e instanceof HttpError && e.status === 402,
  );
  await assert.rejects(discoverBuyers(workspace, { ...market, city: "" }));
  assert.equal(calls.length, 0);
  const result = await discoverBuyers(workspace, {
    ...market,
    workspace_id: randomUUID(),
    only: "all",
  });
  assert.equal(result.total, 2);
  assert.equal(result.results.length, 2);
  assert.ok(
    result.results.some(
      (item) => item.sourceUrl === request.source_url && item.id === request.id,
    ),
  );
  const privateMatch = result.results.find((item) => item.id === imported.id);
  assert.equal(privateMatch?.website, website);
  assert.equal(privateMatch?.prospectId, pid);
  assert.equal(privateMatch?.saved, true);
  assert.ok(!("workspace_id" in result.results[0]));
  assert.deepEqual(buckets, ["radar-read:" + workspace.id]);
});

const local = {
  ...listingOpportunity({
    id: "overture:one",
    source: "overture",
    name: "Oak Dental",
    location: "Leeds",
    industry: "Dentists",
    sourceUrl: "https://explore.overturemaps.org/",
    links: ["https://www.oak.example.org/booking"],
    checkedAt: now,
  })!,
  saveToken: "original-local",
};
const buyer: BuyerResult = {
  ...request,
  sourceUrl: request.source_url,
  verifiedAt: now,
  saved: false,
  prospectId: null,
  intent: 85,
};
const ad: AdSearchCard = {
  id: "ad-one",
  platform: "google",
  business: "Oak Dental",
  domain: "oak.example.org",
  sourceUrl: "https://www.google.com/search?q=oak",
  headline: "Visit Oak",
  copy: "Book now",
  adUrl: null,
  adUrlKind: null,
  landingUrl: null,
  observedAt: now,
  placements: [],
  landing: null,
  saveToken: "signed-ad",
};
const getWebsite = (item: typeof local | { url: string | null }) => item.url;
test("related sources group by a unique local domain without changing signed data or conflating branches", () => {
  const before = JSON.stringify([local, ad, buyer]);
  const grouped = groupDiscovery([local], [buyer], [ad], getWebsite);
  assert.deepEqual(grouped.counts, { buyers: 1, ads: 1 });
  assert.equal(grouped.separate.length, 0);
  assert.deepEqual(
    grouped.related.get(local.id)?.map((lead) => lead.item.id),
    [buyer.id, ad.id],
  );
  const ambiguous = groupDiscovery(
    [local, { ...local, id: "second-branch" }],
    [buyer],
    [ad],
    getWebsite,
  );
  assert.equal(ambiguous.related.size, 0);
  assert.equal(ambiguous.separate.length, 2);
  const similarName = groupDiscovery(
    [{ ...local, url: null }],
    [buyer],
    [ad],
    getWebsite,
  );
  assert.equal(similarName.related.size, 0);
  assert.equal(similarName.separate.length, 2);
  const shared = groupDiscovery(
    [{ ...local, url: "https://sites.google.com/other" }],
    [{ ...buyer, website: "https://sites.google.com/one" }],
    [],
    getWebsite,
  );
  assert.equal(shared.related.size, 0);
  assert.equal(JSON.stringify([local, ad, buyer]), before);
});

test("similar-client results omit the original client from supplemental matches too", () => {
  const seed = {
    id: "won",
    name: "Oak Dental",
    url: website,
    industry: "Dentists",
    city: "Leeds",
    country: "GB",
    location: "Leeds",
  };
  const result = groupDiscovery(
    [],
    [buyer, { ...buyer, id: "different", buyer: "Other", website: null }],
    [ad],
    getWebsite,
    seed,
  );
  assert.deepEqual(result.counts, { ads: 0, buyers: 1 });
  assert.equal(result.separate[0].item.id, "different");
});

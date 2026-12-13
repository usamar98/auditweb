import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  leadAdvice,
  leadPresence,
  listingPoint,
  multiplePhones,
} from "../lib/discovery/lead";
import { discoveryQuerySchema } from "../lib/discovery/types";
import { businessWebsiteField } from "../lib/research/profile";
import { directoryListing, searchOpenSources } from "../lib/server/discovery";
import { collectBusinesses } from "../lib/server/discovery-geo";
import {
  issueOpportunity,
  verifiedOpportunity,
} from "../lib/server/discovery-market-proof";
import { discoveryHub } from "../lib/server/discovery-markets";
import { overtureListing } from "../lib/server/discovery-overture";
import {
  matchWebsite,
  suggestWebsites,
} from "../lib/server/discovery-website-match";
import {
  findLeadWebsite,
  saveLeadWebsite,
} from "../lib/server/discovery-website";
import { startQuickPitch } from "../lib/server/quick-pitches";

const at = "2026-12-13T12:05:00.000Z";
const input = discoveryQuerySchema.parse({
  industry: "Roofing",
  city: "New York",
  country: "US",
});
const point = { latitude: 40.7203, longitude: -74.0003 };
const site = "https://manhattanroofs.com/";
const lead = {
  ...overtureListing(
    {
      id: "6745784f-6bbd-4708-b6ba-280aca133c80",
      "@name": "Manhattan Roofing",
      taxonomy: '{"primary":"roofing"}',
      confidence: 0.92,
      addresses:
        '[{"country":"US","freeform":"447 broadway, Floor 2nd","locality":"New York","region":"US-NY"}]',
      websites: '[""]',
      phones: '["+12125550101"]',
    },
    input,
    { ...point, label: "New York" },
    at,
    point.longitude,
    point.latitude,
    "2026-11-18.0",
  )!,
  market: input,
};
const match = {
  title: lead.name,
  address: "447 Broadway 2nd FL #264, New York, NY 10013",
  ...point,
  place_id: "fixture",
  url: site,
  phone: "+12125550102",
};
const candidate = directoryListing(match, input, at)!;
const w = {
  id: randomUUID(),
  name: "Test",
  userId: randomUUID(),
  plan: "agency",
  email: "tester@example.org",
  onboarded: true,
  preferences: {},
};
const pid = randomUUID();

test("a sparse search can recover website suggestions from the second source and legacy map pins", async () => {
  const older = { ...lead, coordinates: undefined };
  assert.deepEqual(listingPoint(older), point);
  assert.equal(
    listingPoint({
      ...older,
      sourceUrl: "https://example.org/#17/40.7203/-74.0003",
    }),
    undefined,
  );
  const other = {
    ...candidate,
    source: "openstreetmap" as const,
    id: "openstreetmap:node/1",
    sourceUrl: "https://www.openstreetmap.org/node/1",
  };
  const batch = await searchOpenSources(
    async () => [older],
    async () => [other],
  );
  assert.equal(batch.rows[0].url, null);
  const suggestions = suggestWebsites(batch.rows, batch.alsoChecked ?? []);
  assert.equal(suggestions[lead.id].website, site);
  assert.equal(suggestions[lead.id].sourceUrl, other.sourceUrl);
});

test("an empty Overture field gives no sales recommendation and the saved URL takes precedence on later searches", () => {
  assert.equal(lead.url, null);
  assert.equal(leadAdvice(lead).service, undefined);
  assert.equal(leadPresence({ ...lead, priority: "high" }).priority, "review");
  assert.deepEqual(leadPresence(lead, { url: site }), {
    website: site,
    status: "website",
    priority: "review",
    changed: false,
  });
  assert.equal(leadPresence(lead, { url: null }, site).status, "website");
  assert.equal(leadPresence(candidate, { url: null }).changed, true);
  assert.equal(
    collectBusinesses([lead, { ...candidate, location: lead.location }], 1)[0]
      .url,
    site,
  );
  assert.equal(
    collectBusinesses(
      [lead, { ...candidate, location: "500 Broadway, New York, NY" }],
      2,
    ).length,
    2,
  );
});

test("a candidate needs a nearby matching business and a unique website, with conflicting phone numbers flagged", () => {
  const result = matchWebsite(lead, [candidate]);
  assert.equal(result?.website, site);
  assert.equal(result?.phoneConflict, true);
  assert.equal(
    multiplePhones([...lead.contacts!, ...candidate.contacts!]),
    true,
  );
  for (const change of [
    { name: "Another Roofing" },
    { location: "449 Broadway, New York" },
    { coordinates: { ...point, latitude: 40.84 } },
    { coordinates: undefined },
    { url: "https://maps.google.com/?cid=22" },
    { url: "https://facebook.com/roofing" },
  ])
    assert.equal(matchWebsite(lead, [{ ...candidate, ...change }]), null);
  assert.equal(
    matchWebsite(lead, [
      candidate,
      { ...candidate, url: "https://example.org/" },
    ]),
    null,
  );
  assert.equal(
    matchWebsite({ ...lead, location: "447 West 23rd St" }, [
      { ...candidate, location: "447 West 24th St" },
    ]),
    null,
  );
});

test("a blank listing cannot silently authorize a new-site pitch or accept map and social links as business sites", async () => {
  assert.equal(businessWebsiteField.parse("manhattanroofs.com"), site);
  for (const value of [
    "https://maps.app.goo.gl/abc",
    "https://www.google.com/maps/place/name",
    "https://instagram.com./name",
    "https://explore.overturemaps.org",
    "http://localhost/",
  ]) {
    assert.equal(businessWebsiteField.safeParse(value).success, false);
  }
  await assert.rejects(
    startQuickPitch(w, {
      id: randomUUID(),
      prospectId: pid,
      website: null,
      options: {
        template: "New website development",
        price: null,
        currency: "USD",
        timeline: "",
      },
      maxCredits: 0,
    }),
    /confirm the new-site pitch/,
  );
});

test("signed lookups respect provider configuration and corrections persist separately from source evidence", async (t) => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://local.example.org",
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    DATAFORSEO_LOGIN: "test",
    DATAFORSEO_PASSWORD: "fixture",
    DATAFORSEO_LICENSE_CONFIRMED: "false",
    DISCOVERY_OVERPASS_URL: "https://open.example.org/query",
  };
  const previous = Object.keys(env).map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, env);
  t.after(() => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const opportunity = issueOpportunity(w.id, lead);
  let website: string | null = null;
  const requests: { url: URL; body: string }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(
        request instanceof Request ? request.url : String(request),
      );
      const body = String(init?.body || "");
      requests.push({ url, body });
      if (url.hostname === "api.dataforseo.com")
        return Response.json({
          tasks: [{ status_code: 20000, result: [{ items: [match] }] }],
        });
      if (url.hostname === "open.example.org")
        return Response.json({ elements: [] });
      if (url.hostname !== "local.example.org")
        return new Response(null, { status: 404 });
      const resource = url.pathname.split("/").pop();
      if (resource === "active_plan")
        return Response.json([{ discovery_limit: 30 }]);
      if (resource === "limit_request") return Response.json(true);
      if (resource === "api_usage") return new Response(null, { status: 201 });
      if (resource === "set_research_website") {
        website = JSON.parse(body).address;
        return new Response(null, { status: 204 });
      }
      if (resource === "prospects" && !url.searchParams.has("status")) {
        const row = { id: pid, url: website };
        return Response.json([row]);
      }
      if (resource === "discovery_saved")
        return Response.json([
          {
            listing_id: lead.id,
            prospect_id: pid,
            opportunity: lead,
            website: null,
          },
        ]);
      return Response.json([]);
    },
  );
  await assert.rejects(
    findLeadWebsite(w, {
      opportunity: { ...opportunity, name: "Another business" },
    }),
    /Refresh/,
  );
  assert.equal(requests.length, 0);
  const open = await findLeadWebsite(w, { opportunity });
  assert.equal(open.suggestion, null);
  assert.equal(
    requests.some((r) => r.url.hostname === "api.dataforseo.com"),
    false,
  );
  assert.match(
    new URLSearchParams(
      requests.find((r) => r.url.hostname === "open.example.org")!.body,
    ).get("data")!,
    /around:150,/,
  );
  process.env.DATAFORSEO_LICENSE_CONFIRMED = "true";
  const result = await findLeadWebsite(w, { opportunity });
  assert.equal(result.suggestion?.website, site);
  const task = JSON.parse(
    requests.find((r) => r.url.hostname === "api.dataforseo.com")!.body,
  )[0];
  assert.equal(task.title, lead.name);
  assert.equal(task.categories, undefined);
  assert.equal(website, null);
  await saveLeadWebsite(w, { prospectId: pid, url: "manhattanroofs.com" });
  const write = requests.find((r) =>
    r.url.pathname.endsWith("set_research_website"),
  )!;
  assert.deepEqual(JSON.parse(write.body), { pid, wid: w.id, address: site });
  const hub = await discoveryHub(w, { ids: [lead.id] });
  assert.equal(hub.membership[lead.id].url, site);
  assert.equal(hub.saved[0].url, null);
  assert.equal(
    verifiedOpportunity(w.id, hub.saved[0], hub.saved[0].saveToken!).url,
    null,
  );
  assert.ok(
    requests.some(
      (r) =>
        r.url.pathname.endsWith("/prospects") &&
        r.url.searchParams.get("workspace_id") === "eq." + w.id &&
        r.url.searchParams.get("id") === "in.(" + pid + ")",
    ),
  );
});

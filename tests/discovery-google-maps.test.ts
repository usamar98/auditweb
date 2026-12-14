import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  leadAdvice,
  leadPresence,
  mapsLink,
  multiplePhones,
} from "../lib/discovery/lead";
import {
  discoveryQuerySchema,
  opportunitySchema,
} from "../lib/discovery/types";
import { contactDigest } from "../lib/research/contacts-server";
import { directoryListing, discover } from "../lib/server/discovery";
import { homepageEvidence } from "../lib/server/discovery-evidence";
import {
  applyMapsMatch,
  checkGoogleMaps,
} from "../lib/server/discovery-google-maps";
import { verifiedOpportunity } from "../lib/server/discovery-market-proof";
import { saveOpportunity } from "../lib/server/discovery-markets";
import { overtureListing } from "../lib/server/discovery-overture";

const checkedAt = "2026-12-14T12:00:00.000Z";
const input = discoveryQuerySchema.parse({
  city: "New York, NY",
  industry: "Roofing",
  country: "US",
  radiusKm: 5,
});
const point = { latitude: 40.7203, longitude: -74.0003 };
const lead = overtureListing(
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
  checkedAt,
  point.longitude,
  point.latitude,
  "2026-11-18.0",
)!;
const hit = {
  ...point,
  type: "maps_search",
  title: lead.name,
  place_id: "ChIJfixture",
  cid: "3423195427631",
  address: "447 Broadway 2nd FL #264, New York, NY 10013",
  address_info: { address: "447 Broadway 2nd FL #264", country_code: "US" },
  url: "https://manhattanroofs.com/",
  phone: "+1 212-555-0102",
};
const workspace = {
  id: randomUUID(),
  name: "Test",
  userId: randomUUID(),
  plan: "agency",
  email: "tester@example.org",
  onboarded: true,
  preferences: {},
};
function configure(t: TestContext) {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://local.example.org",
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    DATAFORSEO_LOGIN: "fixture",
    DATAFORSEO_PASSWORD: "test",
    DATAFORSEO_LICENSE_CONFIRMED: "true",
    DATAFORSEO_MAPS_ENABLED: "true",
    DATAFORSEO_MAPS_MAX_LOOKUPS: "30",
  };
  const previous = Object.keys(env).map((k) => [k, process.env[k]] as const);
  Object.assign(process.env, env);
  t.after(() => {
    for (const [k, value] of previous) {
      if (value === undefined) delete process.env[k];
      else process.env[k] = value;
    }
  });
}
const response = (items: unknown[]) =>
  Response.json({
    status_code: 20000,
    tasks: [{ status_code: 20000, result: [{ items }] }],
  });

test("a unique nearby Maps result fills the empty Overture website before homepage checks and preserves both phone sources", () => {
  const row = applyMapsMatch(
    lead,
    [{ ...hit, title: "Another Roofing" }, hit],
    "US",
    checkedAt,
  );
  assert.equal(lead.url, null);
  assert.equal(row.id, lead.id);
  assert.equal(row.sourceUrl, lead.sourceUrl);
  assert.equal(row.url, hit.url);
  assert.equal(row.googleMaps?.addedWebsite, true);
  assert.equal(row.websiteStatus, "website");
  assert.equal(
    new URL(mapsLink(row)).searchParams.get("query_place_id"),
    hit.place_id,
  );
  assert.equal(row.evidence[0].url, mapsLink(row));
  assert.deepEqual(
    row.contacts?.map((c) => [c.value, c.source_url]),
    [
      ["+12125550101", lead.sourceUrl],
      ["+12125550102", mapsLink(row)],
    ],
  );
  assert.equal(multiplePhones(row.contacts!), true);
  assert.equal(leadPresence(row, { url: null }).changed, true);
  const corrected = leadPresence(row, { url: "https://other.example.org/" });
  assert.equal(corrected.website, "https://other.example.org/");
  assert.equal(corrected.changed, false);
  const page = homepageEvidence(
    row,
    Buffer.from(
      '<a href="mailto:info@manhattanroofs.com">Email</a><a href="https://wa.me/12125550102">WhatsApp</a>',
    ),
    hit.url,
    checkedAt,
  );
  assert.ok(
    page.contacts?.some(
      (c) => c.kind === "email" && c.value === "info@manhattanroofs.com",
    ),
  );
  assert.ok(
    page.contacts?.some(
      (c) => c.kind === "social" && c.value === "https://wa.me/12125550102",
    ),
  );
  assert.ok(opportunitySchema.safeParse(page).success);
});

test("weak, conflicting, sponsored and ambiguous matches leave the original lead untouched", () => {
  for (const change of [
    { title: "Other Roofing" },
    { latitude: 40.74 },
    { longitude: null },
    { address_info: { address: "449 Broadway" } },
    { address_info: { ...hit.address_info, country_code: "CA" } },
    { type: "maps_paid_item" },
    { is_permanently_closed: true },
    { place_id: null, cid: null },
    { place_id: "invalid/?", cid: null },
  ])
    assert.equal(
      applyMapsMatch(lead, [{ ...hit, ...change }], "US", checkedAt),
      lead,
    );
  assert.equal(
    applyMapsMatch(
      lead,
      [hit, { ...hit, place_id: "ChIJother" }],
      "US",
      checkedAt,
    ),
    lead,
  );
  const otherSite = { ...lead, url: "https://other.example.org/" };
  assert.equal(applyMapsMatch(otherSite, [hit], "US", checkedAt), otherSite);
  const noAddress = { ...lead, location: "Near New York" };
  assert.equal(applyMapsMatch(noAddress, [hit], "US", checkedAt), noAddress);
  assert.equal(
    applyMapsMatch(
      noAddress,
      [{ ...hit, phone: lead.contacts![0].value }],
      "US",
      checkedAt,
    ).url,
    hit.url,
  );
  const directory = directoryListing(
    { ...hit, url: null, phone: null },
    input,
    checkedAt,
  )!;
  assert.equal(
    applyMapsMatch(
      directory,
      [{ ...hit, place_id: "ChIJdifferent" }],
      "US",
      checkedAt,
    ),
    directory,
  );
  const cidOnly = directoryListing(
    { ...hit, place_id: null, url: null },
    input,
    checkedAt,
  )!;
  assert.equal(
    applyMapsMatch(cidOnly, [{ ...hit, place_id: null }], "US", checkedAt)
      .googleMaps?.sourceUrl,
    "https://maps.google.com/?cid=" + hit.cid,
  );
});

test("phone-only listings stay unverified and only explicit business contacts are linked", () => {
  for (const url of [
    null,
    "https://www.google.com/maps/search/",
    "https://instagram.com/example",
    "http://localhost/",
    "https://user:pw@example.org",
    "javascript:alert(1)",
  ]) {
    const row = applyMapsMatch(lead, [{ ...hit, url }], "US", checkedAt);
    assert.equal(row.url, null);
    assert.equal(leadPresence(row).status, "not_listed");
    assert.equal(leadAdvice(row).service, undefined);
    assert.equal(row.contacts?.length, 2);
    assert.ok(row.contacts?.every((c) => c.kind === "phone"));
  }
  const contacts = (contact_url: string) =>
    applyMapsMatch(lead, [{ ...hit, contact_url }], "US", checkedAt).contacts!;
  assert.equal(
    contacts("https://wa.me/12125550102?text=hello").at(-1)?.value,
    "https://wa.me/12125550102",
  );
  assert.equal(
    contacts("mailto:info@manhattanroofs.com").at(-1)?.kind,
    "email",
  );
  assert.equal(contacts("mailto:someone@manhattanroofs.com").length, 2);
  assert.equal(contacts(hit.url + "contact-us/").at(-1)?.kind, "contact_page");
  assert.equal(contacts("https://other.example.org/contact").length, 2);
});

test("lookups require licensed opt-in, prioritize missing details and bound paid calls", async (t) => {
  configure(t);
  const calls: { url: string; init?: RequestInit }[] = [];
  const request: typeof fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return response([hit]);
  };
  const complete = directoryListing(
    { ...hit, title: "Other Business" },
    input,
    checkedAt,
  )!;
  const rows = [complete, lead];
  const check = (licensed = true) =>
    checkGoogleMaps(rows, input, point, licensed, request);
  assert.equal((await check(false)).rows, rows);
  for (const [key, value] of [
    ["DATAFORSEO_MAPS_ENABLED", "false"],
    ["DATAFORSEO_LICENSE_CONFIRMED", "false"],
    ["DATAFORSEO_PASSWORD", ""],
    ["DATAFORSEO_LOGIN", ""],
    ["DATAFORSEO_MAPS_MAX_LOOKUPS", "0"],
    ["DATAFORSEO_MAPS_MAX_LOOKUPS", "-2"],
    ["DATAFORSEO_MAPS_MAX_LOOKUPS", "oops"],
  ]) {
    const original = process.env[key]!;
    process.env[key] = value;
    assert.equal((await check()).rows, rows);
    process.env[key] = original;
  }
  assert.equal(calls.length, 0);
  process.env.DATAFORSEO_MAPS_MAX_LOOKUPS = "1";
  const result = await check();
  assert.deepEqual(result.stats, { attempted: 1, matched: 1, failed: 0 });
  assert.equal(result.rows[0], complete);
  assert.equal(result.rows[1].url, hit.url);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://api.dataforseo.com/v3/serp/google/maps/live/advanced",
  );
  assert.equal(calls[0].init?.method, "POST");
  assert.equal(calls[0].init?.redirect, "error");
  assert.equal(
    new Headers(calls[0].init?.headers).get("authorization"),
    "Basic " + Buffer.from("fixture:test").toString("base64"),
  );
  const tasks = JSON.parse(String(calls[0].init?.body));
  assert.equal(tasks.length, 1);
  assert.match(tasks[0].keyword, /Manhattan Roofing 447 broadway/i);
  assert.doesNotMatch(tasks[0].keyword, /5550101/);
  assert.equal(tasks[0].location_coordinate, "40.720300,-74.000300,17z");
  assert.equal(tasks[0].max_crawl_pages, 1);
  assert.equal(tasks[0].depth, 10);
  assert.equal(tasks[0].language_code, "en");
  await checkGoogleMaps(rows, { ...input, language: "es" }, point, true, request);
  const [translated] = JSON.parse(String(calls[1].init?.body));
  assert.equal(translated.language_code, "es");
  assert.equal(translated.keyword, tasks[0].keyword);
});

test("provider errors preserve the leads and a billing error stops pending requests", async (t) => {
  configure(t);
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...lead,
    id: lead.id + "-" + i,
  }));
  const result = await checkGoogleMaps(rows, input, point, true, async () =>
    Response.json({ status_code: 40200, tasks: null }),
  );
  assert.ok(
    result.stats &&
      result.stats.attempted <= 6 &&
      result.stats.failed === result.stats.attempted,
  );
  assert.deepEqual(result.rows, rows);
  for (const request of [
    async () => new Response(null, { status: 429 }),
    async () => Response.json({ bad: true }),
    async () => {
      throw new Error("Timeout");
    },
  ]) {
    const fallback = await checkGoogleMaps([lead], input, point, true, request);
    assert.deepEqual(fallback.stats, { attempted: 1, matched: 0, failed: 1 });
    assert.equal(fallback.rows[0], lead);
  }
});

test("interactive Discover filters suppressions, signs and saves Maps contacts, and skips live requests for weekly watches", async (t) => {
  configure(t);
  const usage: { operation: string; units: number }[] = [];
  const pid = randomUUID();
  const calls: string[] = [];
  let blocked = false;
  let saved:
    | { item: Record<string, unknown>; contacts: { value: string }[] }
    | undefined;
  t.mock.method(
    globalThis,
    "fetch",
    async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(
        request instanceof Request ? request.url : String(request),
      );
      const resource = url.pathname.split("/").pop()!;
      calls.push(resource);
      if (url.hostname === "api.dataforseo.com") {
        if (url.pathname.endsWith("/business_listings/search/live"))
          return response([{ ...hit, url: null, phone: null }]);
        if (url.pathname.endsWith("/google/maps/live/advanced"))
          return response([{ ...hit, url: null }]);
      }
      if (url.hostname !== "local.example.org")
        return new Response(null, { status: 404 });
      if (resource === "active_plan")
        return Response.json([{ discovery_limit: 50 }]);
      if (resource === "limit_request") return Response.json(true);
      if (resource === "api_usage") {
        const body = JSON.parse(String(init?.body));
        usage.push(...(Array.isArray(body) ? body : [body]));
        return new Response(null, { status: 201 });
      }
      if (resource === "research_suppressions")
        return Response.json(
          blocked
            ? [{ digest: contactDigest(workspace.id, "phone", "+12125550102") }]
            : [],
        );
      if (resource === "save_discovery_lead") {
        saved = JSON.parse(String(init?.body));
        return Response.json({ id: "saved", prospectId: pid });
      }
      return new Response(null, { status: 404 });
    },
  );
  const query = { ...input, minRating: 1 };
  const search = await discover(workspace, query);
  assert.deepEqual(search.maps, { attempted: 1, matched: 1, failed: 0 });
  assert.deepEqual(
    usage.map((u) => [u.operation, u.units]),
    [
      ["listing search", 1],
      ["Google Maps live lookup", 1],
    ],
  );
  const row = search.results[0];
  assert.equal(row.contacts?.[0].value, "+12125550102");
  assert.equal(
    verifiedOpportunity(workspace.id, row, row.saveToken!).googleMaps
      ?.sourceUrl,
    mapsLink(row),
  );
  assert.throws(() =>
    verifiedOpportunity(
      workspace.id,
      { ...row, googleMaps: undefined },
      row.saveToken!,
    ),
  );
  assert.equal(
    (await saveOpportunity(workspace, { opportunity: row })).prospectId,
    pid,
  );
  assert.equal(saved?.item.contacts, undefined);
  assert.ok(saved?.item.googleMaps);
  assert.equal(saved?.contacts[0].value, "+12125550102");
  blocked = true;
  const again = await discover(workspace, query);
  assert.deepEqual(again.results[0].contacts, []);
  assert.doesNotMatch(JSON.stringify(again), /12125550102/);
  const watch = await discover(workspace, query, { scheduled: true });
  assert.equal(watch.maps, undefined);
  assert.equal(watch.results[0].googleMaps, undefined);
  assert.equal(calls.filter((k) => k === "advanced").length, 2);
});

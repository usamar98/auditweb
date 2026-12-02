import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SponsoredAd } from "../lib/agency/ad-search-types";
import {
  discoverAdvertisers,
  reviewAds,
  saveAdvertiser,
} from "../lib/server/ad-search";
import type { Workspace } from "../lib/server/session";

const sourceUrl = "https://www.google.com/search?q=roofers+Austin";
const adUrl = "https://www.google.com/aclk?sa=L&ai=fixture";
const creative =
  "https://adstransparency.google.com/advertiser/AR123/creative/CR456?region=US";
const input = { niche: "Roofers", city: "Austin, TX", country: "US" };

test("city advertiser discovery gates paid calls, shares the Discovery budget and atomically saves the signed original evidence", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  await db.exec(readFileSync("supabase/install-fresh.sql", "utf8"));
  const value = async <T = string>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T> => (await db.query<{ result: T }>(sql, params)).rows[0].result;
  async function workspace(paid: boolean): Promise<Workspace> {
    const userId = randomUUID(),
      email = userId + "@example.test";
    await db.query("insert into auth.users values ($1,$2)", [userId, email]);
    const id = await value(
      "select id as result from workspaces where owner_id=$1",
      [userId],
    );
    if (paid)
      await db.query(
        "update subscriptions set plan_id='agency',status='active',expires_at=now()+interval '1 day' where workspace_id=$1",
        [id],
      );
    return {
      id,
      name: "Test agency",
      userId,
      onboarded: true,
      email,
      preferences: {},
      plan: paid ? "agency" : "free",
    };
  }
  const agency = await workspace(true),
    second = await workspace(true),
    free = await workspace(false);
  await db.query("update plans set discovery_limit=3 where id='agency'");
  const config = {
    NEXT_PUBLIC_SUPABASE_URL: "https://database.example.com",
    SUPABASE_SERVICE_ROLE_KEY: "unit-local-only",
    DATAFORSEO_ADS_ENABLED: "false",
    DATAFORSEO_LOGIN: "fixture",
    DATAFORSEO_PASSWORD: "fixture",
    DATAFORSEO_LICENSE_CONFIRMED: "true",
  };
  const original = Object.fromEntries(
    Object.keys(config).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, config);
  t.after(() => {
    for (const [key, previous] of Object.entries(original)) {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  });
  const queries: string[] = [],
    archiveDomains: string[] = [],
    saves: string[] = [];
  const observedAt = new Date().toISOString();
  t.mock.method(
    globalThis,
    "fetch",
    async (arg: RequestInfo | URL, options?: RequestInit) => {
      const url = new URL(arg instanceof Request ? arg.url : String(arg));
      const body = JSON.parse(String(options?.body || "null"));
      if (url.hostname === "api.dataforseo.com") {
        assert.equal(options?.method, "POST");
        if (url.pathname === "/v3/serp/google/ads_search/live/advanced") {
          archiveDomains.push(body[0].target);
          assert.match(body[0].location_coordinate, /^30\.\d+,-97\.\d+$/);
          if (body[0].target === "candidate1.example.org")
            return new Response(null, { status: 503 });
          if (/^candidate[2-9]/.test(body[0].target))
            return Response.json({
              status_code: 20000,
              tasks: [{ status_code: 40102, result: null }],
            });
          return Response.json({
            status_code: 20000,
            tasks: [
              {
                status_code: 20000,
                data: { target: body[0].target },
                result: [
                  {
                    datetime: observedAt,
                    items: [
                      {
                        type: "ads_search",
                        advertiser_id: "AR123",
                        creative_id: "CR456",
                        title: "Fixture Roofing",
                        url: creative,
                        last_shown: observedAt,
                      },
                    ],
                  },
                ],
              },
            ],
          });
        }
        const engine = url.pathname.split("/")[3];
        assert.ok(["google", "bing", "yahoo"].includes(engine));
        const searchPage =
          engine === "google"
            ? sourceUrl
            : engine === "bing"
              ? "https://www.bing.com/search?q=roofers+Austin"
              : "https://search.yahoo.com/search?p=roofers+Austin";
        const keyword = String(body[0].keyword);
        queries.push(keyword);
        if (
          keyword.startsWith("All unavailable") ||
          (keyword.startsWith("No placements") && engine === "yahoo")
        )
          return new Response(null, { status: 503 });
        return Response.json({
          status_code: 20000,
          tasks: [
            {
              status_code: 20000,
              result: [
                {
                  datetime: observedAt,
                  check_url: searchPage,
                  items: [
                    ...(keyword.startsWith("Archive only")
                      ? Array.from({ length: 6 }, (_, i) => ({
                          type: "organic",
                          domain: `candidate${i}.example.org`,
                          title: "Organic business",
                          url: `https://candidate${i}.example.org/`,
                        }))
                      : []),
                    ...(keyword.toLowerCase().includes("roofers")
                      ? [
                          {
                            type: "paid",
                            domain: "roofer.example.org",
                            title: "Local roof inspections",
                            description: "Book a visit",
                            website_name: "Fixture Roofing",
                            url:
                              engine === "google"
                                ? adUrl
                                : "https://www.bing.com/aclick?fixture=1",
                          },
                        ]
                      : []),
                  ],
                },
              ],
            },
          ],
        });
      }
      assert.equal(
        url.origin,
        config.NEXT_PUBLIC_SUPABASE_URL,
        "Unexpected external call",
      );
      const path = url.pathname;
      if (path === "/rest/v1/rpc/active_plan") {
        return Response.json(
          await value("select to_jsonb(active_plan($1)) as result", [body.wid]),
        );
      }
      if (path === "/rest/v1/rpc/limit_request") {
        return Response.json(
          await value("select limit_request($1,$2,$3) as result", [
            body.bucket,
            body.maximum,
            body.seconds,
          ]),
        );
      }
      if (path === "/rest/v1/api_usage") {
        await db.query(
          "insert into api_usage(workspace_id,provider,operation,units) values($1,$2,$3,$4)",
          [body.workspace_id, body.provider, body.operation, body.units],
        );
        return new Response(null, { status: 201 });
      }
      assert.equal(path, "/rest/v1/rpc/save_researched_opportunity");
      saves.push(body.wid);
      const saved = await value(
        "select save_researched_opportunity($1,$2) as result",
        [body.wid, JSON.stringify(body.item)],
      );
      return Response.json(saved);
    },
  );
  await assert.rejects(
    discoverAdvertisers(agency, input),
    /configured ad provider/,
  );
  process.env.DATAFORSEO_ADS_ENABLED = "true";
  await assert.rejects(
    discoverAdvertisers({ ...free, plan: "agency" }, input),
    /paid workspace/,
  );
  await assert.rejects(
    discoverAdvertisers(agency, {
      ...input,
      city: "Unknown city in the example",
    }),
    /City not found/i,
  );
  assert.equal(queries.length, 0);
  const [view, concurrent] = await Promise.all([
    discoverAdvertisers(agency, input),
    discoverAdvertisers(agency, input),
  ]);
  assert.deepEqual(view, concurrent);
  assert.equal(queries.length, 3);
  assert.deepEqual(archiveDomains, ["roofer.example.org"]);
  assert.ok(view.sources.every((source) => source.status === "ok"));
  assert.equal(view.location, "Austin, TX, US");
  assert.equal(view.results.length, 1);
  const ad = view.results[0];
  assert.equal(ad.business, "Fixture Roofing");
  assert.deepEqual(
    ad.placements.map((p) => p.platform),
    ["google", "bing", "yahoo", "transparency"],
  );
  assert.equal(ad.adUrl, adUrl);
  assert.equal(ad.sourceUrl, sourceUrl);
  assert.equal(ad.observedAt, observedAt);
  assert.equal(
    ad.landing,
    null,
    "tracking-only clicks must never enter the page checker",
  );
  assert.ok(ad.saveToken);
  const token = ad.saveToken;
  const holder = JSON.parse(Buffer.from(token, "base64url").toString());
  const tamper = (patch: Record<string, unknown>) =>
    Buffer.from(JSON.stringify({ ...holder, ...patch })).toString("base64url");
  await assert.rejects(saveAdvertiser(second, { token }), /Refresh/);
  await assert.rejects(
    saveAdvertiser(agency, { token: tamper({ source: "openstreetmap" }) }),
    /Invalid advertiser/,
  );
  await assert.rejects(
    saveAdvertiser(agency, { token: tamper({ name: "Different business" }) }),
    /Refresh/,
  );
  await assert.rejects(saveAdvertiser(free, { token }), /paid discovery/);
  assert.equal(saves.length, 0);
  const first = await saveAdvertiser(agency, { token });
  assert.ok(first.prospectId);
  assert.deepEqual(await saveAdvertiser(agency, { token }), first);
  assert.deepEqual(saves, [agency.id, agency.id]);
  assert.equal(
    await value<number>(
      "select count(*)::int as result from prospects where workspace_id=$1",
      [agency.id],
    ),
    1,
  );
  const stored = await value<typeof holder>(
    "select opportunity as result from discovery_saved where workspace_id=$1 and prospect_id=$2",
    [agency.id, first.prospectId],
  );
  assert.equal(stored.source, "dataforseo");
  assert.equal(stored.sourceUrl, sourceUrl);
  assert.equal(stored.checkedAt, observedAt);
  assert.equal(stored.location, "Ad shown in Austin, TX, US");
  assert.ok(
    stored.evidence.some((item: { url: string }) => item.url === adUrl),
  );
  assert.ok(stored.evidence.some((e: { url: string }) => e.url === creative));
  assert.ok(
    stored.evidence.some(
      (e: { label: string }) => e.label === "Sponsored Yahoo result",
    ),
  );
  const none = await discoverAdvertisers(agency, {
    ...input,
    niche: "No placements",
  });
  assert.deepEqual(none.results, []);
  assert.equal(
    none.sources.find((s) => s.platform === "yahoo")?.status,
    "unavailable",
  );
  assert.equal(
    none.sources.find((s) => s.platform === "transparency")?.status,
    "skipped",
  );
  const archiveOnly = await discoverAdvertisers(second, {
    ...input,
    niche: "Archive only",
  });
  assert.equal(archiveOnly.results[0].platform, "transparency");
  assert.equal(archiveOnly.results.length, 1);
  assert.equal(
    archiveOnly.sources.find((s) => s.platform === "transparency")?.status,
    "partial",
  );
  assert.deepEqual(
    archiveDomains.slice(1),
    [0, 1, 2, 3].map((i) => `candidate${i}.example.org`),
  );
  assert.equal(archiveOnly.results[0].adUrl, creative);
  assert.equal(archiveOnly.results[0].landing, null);
  const archiveSaved = JSON.parse(
    Buffer.from(archiveOnly.results[0].saveToken!, "base64url").toString(),
  );
  assert.equal(
    archiveSaved.location,
    "Business found in search for Austin, TX, US",
  );
  assert.equal(archiveSaved.evidence[0].url, creative);
  await assert.rejects(
    discoverAdvertisers(second, { ...input, niche: "All unavailable" }),
    /sources are currently unavailable/,
  );
  process.env.DATAFORSEO_LICENSE_CONFIRMED = "false";
  const noStorage = await discoverAdvertisers(agency, input);
  assert.equal(noStorage.results[0].saveToken, null);
  await assert.rejects(saveAdvertiser(agency, { token }), /disabled/);
  await assert.rejects(
    discoverAdvertisers(agency, { ...input, niche: "Exhausted" }),
    /allowance for this month/,
  );
  assert.equal(queries.length, 15);
  // Use the same bucket used by ordinary Discover to verify both share one durable quota.
  const month = new Date().toISOString().slice(0, 7);
  assert.equal(
    await value<boolean>("select limit_request($1,3,2764800) as result", [
      "discovery:" + agency.id + ":" + month,
    ]),
    false,
  );
  assert.equal(
    await value<number>(
      "select count(*)::int as result from api_usage where workspace_id=$1 and provider='dataforseo' and operation='sponsored search'",
      [agency.id],
    ),
    3,
  );
  assert.equal(
    await value<number>(
      "select sum(units)::int as result from api_usage where workspace_id=$1",
      [agency.id],
    ),
    11,
  );
});

test("reviewing sponsored ads sends only genuine advertiser destinations to the lightweight checker", async (t) => {
  const previous = process.env.DATAFORSEO_LICENSE_CONFIRMED;
  process.env.DATAFORSEO_LICENSE_CONFIRMED = "false";
  t.after(() => {
    if (previous === undefined) delete process.env.DATAFORSEO_LICENSE_CONFIRMED;
    else process.env.DATAFORSEO_LICENSE_CONFIRMED = previous;
  });
  const ad: SponsoredAd = {
    id: "direct",
    platform: "google",
    business: "Example roofing",
    domain: "roofer.example.org",
    headline: "Roof inspections",
    copy: "Roof inspections. Book a visit.",
    sourceUrl,
    observedAt: new Date().toISOString(),
    adUrl,
    adUrlKind: "sponsored",
    landingUrl: "https://roofer.example.org/inspect",
  };
  const sent: string[][] = [];
  const results = await reviewAds(
    "workspace",
    input,
    "Austin, TX, US",
    [
      { ...ad, placements: [ad] },
      { ...ad, id: "tracking-only", landingUrl: null, placements: [ad] },
    ],
    async (url, copy) => {
      sent.push([url, copy]);
      return {
        status: "checked",
        url,
        checkedAt: ad.observedAt,
        summary: "Compared the advertisement to the landing page.",
        signals: [{ label: "Booking", value: "Booking link detected" }],
      };
    },
  );
  assert.deepEqual(sent, [[ad.landingUrl, ad.copy]]);
  assert.equal(results[0].landing?.signals[0].label, "Booking");
  assert.equal(results[1].landing, null);
});

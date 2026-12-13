import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Opportunity } from "../lib/discovery/types";
import { DISCOVERY_RESULT_LIMIT } from "../lib/discovery/limits";
import {
  issueOpportunity,
  verifiedOpportunity,
} from "../lib/server/discovery-market-proof";

const when = "2026-12-02T08:00:00.000Z";
function listing(id: string, url: string | null = null): Opportunity {
  const sourceUrl = "https://www.openstreetmap.org/node/" + id;
  return {
    id: "openstreetmap:node/" + id,
    name: "Local trade " + id,
    industry: "Plumbing",
    location: "Austin",
    source: "openstreetmap",
    sourceUrl,
    checkedAt: when,
    url,
    socialUrl: null,
    websiteStatus: url ? "website" : "not_listed",
    priority: "review",
    pitchAngle: "Confirm the business's online presence.",
    evidence: [
      {
        label: "Listing",
        detail: "Source checked",
        url: sourceUrl,
        checkedAt: when,
      },
    ],
    rating: null,
    reviewCount: null,
  };
}

test("evidence signatures bind the observed content to its workspace", () => {
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-secret";
  try {
    const item = listing("234");
    const signed = issueOpportunity("one", item);
    assert.deepEqual(
      verifiedOpportunity("one", signed, signed.saveToken!),
      item,
    );
    const earlier = {
      ...item,
      market: { industry: "Plumbing", city: "Austin", country: "US" },
    };
    const oldProof = issueOpportunity("one", earlier).saveToken!;
    assert.deepEqual(
      verifiedOpportunity("one", earlier, oldProof).market,
      earlier.market,
    );
    const cityOnly = {
      ...earlier,
      market: { ...earlier.market, radiusKm: null },
    };
    const cityProof = issueOpportunity("one", cityOnly).saveToken!;
    assert.deepEqual(
      verifiedOpportunity("one", cityOnly, cityProof).market,
      cityOnly.market,
    );
    assert.throws(
      () => verifiedOpportunity("one", earlier, cityProof),
      /Refresh/,
    );
    assert.throws(
      () =>
        verifiedOpportunity(
          "one",
          {
            ...earlier,
            market: { ...earlier.market, radiusKm: 50 },
          },
          oldProof,
        ),
      /Refresh/,
    );
    assert.throws(
      () => verifiedOpportunity("two", signed, signed.saveToken!),
      /Refresh/,
    );
    assert.throws(
      () =>
        verifiedOpportunity(
          "one",
          { ...signed, name: "Different company" },
          signed.saveToken!,
        ),
      /Refresh/,
    );
    assert.throws(
      () => verifiedOpportunity("one", signed, "invalid"),
      /Refresh/,
    );
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
});

test("shortlist limits, saved market baselines, lease retries and tenant access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key,email text);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated,service_role;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    const radiusMigration = "20261202123849_discovery_radius.sql";
    for (const name of readdirSync("supabase/migrations")
      .filter((n) => n.endsWith(".sql"))
      .filter((n) => n < radiusMigration)
      .sort())
      await db.exec(readFileSync("supabase/migrations/" + name, "utf8"));
    const field = async <T = string>(sql: string, args: unknown[] = []) =>
      Object.values((await db.query<Record<string, T>>(sql, args)).rows[0])[0];
    const owner = randomUUID(),
      other = randomUUID();
    await db.query(
      "insert into auth.users(id,email) values($1,'a@test.invalid'),($2,'b@test.invalid')",
      [owner, other],
    );
    const wid = await field("select id from workspaces where owner_id=$1", [
      owner,
    ]);
    const otherWid = await field(
      "select id from workspaces where owner_id=$1",
      [other],
    );
    await db.exec("set role service_role");
    const save = (o: Opportunity) =>
      field<{ id: string; prospectId: string | null }>(
        "select save_discovery_opportunity($1,$2)",
        [wid, JSON.stringify(o)],
      );
    const first = {
      ...listing("1"),
      market: {
        industry: "Plumbing",
        city: "Austin",
        country: "US",
        radiusKm: null,
      },
    };
    assert.deepEqual(await save(first), { id: first.id, prospectId: null });
    assert.deepEqual(
      await field(
        "select opportunity->'market' from discovery_saved where workspace_id=$1 and listing_id=$2",
        [wid, first.id],
      ),
      first.market,
    );
    assert.deepEqual(await save(first), { id: first.id, prospectId: null });
    const web = await save(listing("2", "https://shop.example/"));
    assert.ok(web.prospectId);
    await save(listing("3"));
    await assert.rejects(save(listing("4")), /Prospect limit/);
    await assert.rejects(
      field("select add_prospect($1,$2)", [
        wid,
        JSON.stringify({ name: "manual", url: "https://other.example" }),
      ]),
      /Prospect limit/,
    );
    assert.ok(
      (
        await save({
          ...first,
          url: "https://one.example",
          checkedAt: "2026-12-04T08:00:00.000Z",
          websiteStatus: "website",
        })
      ).prospectId,
    );
    assert.equal(
      await field<number>(
        "select count(*)::int from prospects where workspace_id=$1",
        [wid],
      ),
      2,
    );
    assert.equal(
      await field<number>(
        "select count(*)::int from discovery_saved where workspace_id=$1",
        [otherWid],
      ),
      0,
    );

    const watch = (city: string) =>
      field("select watch_discovery_market($1,'Plumbing',$2,'US')", [
        wid,
        city,
      ]);
    await assert.rejects(watch("Austin"), /require paid/);
    await db.query(
      "update subscriptions set plan_id='agency',status='active',expires_at=now()+interval '1 year' where workspace_id=$1",
      [wid],
    );
    const market = await watch("Austin");
    const oldLease = await field<{ ticket: string }>(
      "select claim_discovery_market()",
    );
    const oldHit = JSON.stringify([listing("legacy")]);
    await db.query(
      "select finish_discovery_market($1,$2,$3,null,'openstreetmap')",
      [market, oldLease.ticket, oldHit],
    );
    await db.query(
      "update discovery_markets set next_check_at=now() where id=$1",
      [market],
    );
    const inFlight = await field<{ ticket: string }>(
      "select claim_discovery_market()",
    );
    await db.exec("reset role");
    await db.exec(
      readFileSync("supabase/migrations/" + radiusMigration, "utf8"),
    );
    await db.exec("set role service_role");
    assert.equal(
      await field("select radius_km from discovery_markets where id=$1", [
        market,
      ]),
      15,
    );
    assert.equal(
      await field(
        "select count(*)::int from discovery_market_hits where market_id=$1",
        [market],
      ),
      1,
    );
    assert.equal(
      await field(
        "select finish_discovery_market($1,$2,$3,null,'openstreetmap')",
        [market, inFlight.ticket, oldHit],
      ),
      false,
    );
    assert.equal(await watch("austin"), market);
    const getClaim = () =>
      field<{ id: string; ticket: string; radiusKm: number } | null>(
        "select claim_discovery_market_radius()",
      );
    const firstClaim = await getClaim();
    assert.equal(firstClaim?.id, market);
    assert.equal(firstClaim?.radiusKm, 15);
    assert.equal(await getClaim(), null);
    const finish = (
      ticket: string,
      ids: string[],
      error: string | null = null,
      source: Opportunity["source"] = "openstreetmap",
    ) =>
      field<boolean>("select finish_discovery_market($1,$2,$3,$4,$5)", [
        market,
        ticket,
        JSON.stringify(
          ids.map((id) => ({ ...listing(id), id: source + ":" + id, source })),
        ),
        error,
        source,
      ]);
    assert.equal(await finish(firstClaim!.ticket, ["5", "6"]), true);
    assert.equal(await finish(firstClaim!.ticket, ["7"]), false);
    assert.equal(
      await field<number>(
        "select count(*)::int from discovery_market_hits where is_new",
      ),
      0,
    );
    const due = () =>
      db.query("update discovery_markets set next_check_at=now() where id=$1", [
        market,
      ]);
    await due();
    assert.equal(
      await finish((await getClaim())!.ticket, ["5", "7", "7"]),
      true,
    );
    assert.equal(
      await field<number>(
        "select new_count from discovery_markets where id=$1",
        [market],
      ),
      1,
    );
    assert.equal(
      await field<number>(
        "select count(*)::int from notifications where workspace_id=$1",
        [wid],
      ),
      1,
    );
    const lastSuccess = await field<Date>(
      "select last_checked_at from discovery_markets where id=$1",
      [market],
    );
    await due();
    assert.ok(
      await finish((await getClaim())!.ticket, [], "Provider unavailable"),
    );
    assert.deepEqual(
      await field<Date>(
        "select last_checked_at from discovery_markets where id=$1",
        [market],
      ),
      lastSuccess,
    );
    await due();
    assert.ok(
      await finish((await getClaim())!.ticket, ["7", "9"], null, "overture"),
    );
    assert.equal(
      await field<number>(
        "select new_count from discovery_markets where id=$1",
        [market],
      ),
      0,
    );
    await due();
    assert.ok(
      await finish(
        (await getClaim())!.ticket,
        ["7", "9", "10"],
        null,
        "overture",
      ),
    );
    assert.equal(
      await field<number>(
        "select new_count from discovery_markets where id=$1",
        [market],
      ),
      1,
    );
    await due();
    assert.ok(await finish((await getClaim())!.ticket, [], null, "dataforseo"));
    await due();
    assert.ok(
      await finish((await getClaim())!.ticket, ["11"], null, "dataforseo"),
    );
    assert.equal(
      await field<number>(
        "select new_count from discovery_markets where id=$1",
        [market],
      ),
      1,
    );
    const baseline = Array.from(
      { length: DISCOVERY_RESULT_LIMIT },
      (_, index) => ({
        ...listing(String(100 + index)),
        market: {
          industry: "Plumbing",
          city: "Austin",
          country: "US",
          radiusKm: 25,
        },
        checkedAt: new Date().toISOString(),
      }),
    );
    const sizedWatch = (radius: number, items: unknown[]) =>
      field(
        "select watch_discovery_market($1,'Plumbing','Austin','US',$2,$3)",
        [wid, radius, JSON.stringify(items)],
      );
    const seeded = await sizedWatch(25, baseline);
    assert.notEqual(seeded, market);
    assert.equal(await sizedWatch(25, []), seeded);
    assert.equal(await sizedWatch(15, []), market);
    await assert.rejects(sizedWatch(999, []), /Invalid discovery radius/);
    assert.equal(
      await field<boolean>(
        "select last_checked_at is not null and next_check_at>now() from discovery_markets where id=$1",
        [seeded],
      ),
      true,
    );
    assert.equal(
      await field<number>(
        "select count(*)::int from discovery_market_hits where market_id=$1 and not is_new",
        [seeded],
      ),
      DISCOVERY_RESULT_LIMIT,
    );
    const mismatched = await sizedWatch(50, baseline);
    assert.equal(
      await field(
        "select count(*)::int from discovery_market_hits where market_id=$1",
        [mismatched],
      ),
      0,
    );
    const radiusClaim = await getClaim();
    assert.equal(radiusClaim?.id, mismatched);
    assert.equal(radiusClaim?.radiusKm, 50);
    for (const city of ["A", "B"]) await watch(city);
    await assert.rejects(watch("E"), /watch limit/);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(
      db.query("select * from discovery_saved"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select claim_discovery_market_radius()"),
      /permission denied/,
    );
    await assert.rejects(sizedWatch(5, []), /permission denied/);
    await db.exec("reset role");
    await db.query("delete from discovery_markets where id=$1", [market]);
    assert.equal(
      await field<number>(
        "select count(*)::int from discovery_market_hits where market_id=$1",
        [market],
      ),
      0,
    );
  } finally {
    await db.close();
  }
});

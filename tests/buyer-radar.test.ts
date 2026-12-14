import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  activeRequest,
  filtersSchema,
  manualClassification,
  matches,
  radarScores,
  type Opportunity,
} from "../lib/radar/model";
import { ukProcurement, ProviderFailure } from "../lib/radar/providers";
import { latestNotice } from "../lib/server/radar-sync";
import { publicActiveRows, radarPool } from "../lib/server/radar";
import { interpretRequest } from "../lib/radar/interpret";
import {
  approvedSource,
  verifyAuthorizedSource,
} from "../lib/radar/authorized-source";

const time = "2026-12-02T09:00:00Z";
const source = {
  ocid: "ocds-h6vhtk-aa1122",
  id: "000111-2026",
  date: "2026-12-01T09:00:00Z",
  tag: ["tender"],
  buyer: { id: "GB-TEST-1", name: "Example test buyer" },
  parties: [
    {
      id: "GB-TEST-1",
      address: { countryName: "United Kingdom", locality: "Leeds" },
      contactPoint: { email: "procurement@unit.example" },
    },
  ],
  tender: {
    title: "Website redesign tender",
    description: "We require a website redesign.",
    status: "active",
    tenderPeriod: { endDate: "2026-12-08T10:00:00Z" },
  },
};
const base = {
  ...ukProcurement.normalize(source, time)!,
  id: randomUUID(),
  created_at: time,
} satisfies Opportunity;
test("active queries push freshness and lifecycle into the database and only share public rows", async (t) => {
  const one = randomUUID(),
    two = randomUUID();
  const privateRows = new Map<string, Opportunity>(
    [one, two].map((wid) => [
      wid,
      { ...base, workspace_id: wid, id: randomUUID() },
    ]),
  );
  const queries: URL[] = [];
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://radar-unit.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-service-key";
  t.after(() => {
    for (const [name, original] of Object.entries(env)) {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    }
  });
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    queries.push(url);
    const scope = url.searchParams.get("workspace_id");
    if (url.pathname.endsWith("/radar_workspace_items")) {
      assert.ok(scope === "eq." + one || scope === "eq." + two);
      assert.ok(url.searchParams.get("opportunity_id")?.startsWith("in.("));
      return Response.json([]);
    }
    assert.equal(url.searchParams.get("status"), "eq.open");
    assert.equal(url.searchParams.get("source_status"), "eq.available");
    assert.match(
      url.searchParams.get("classification")!,
      /Explicit buying request/,
    );
    assert.deepEqual(url.searchParams.getAll("verified_at"), [
      "gt.2026-11-29T09:00:00.000Z",
      "lte.2026-12-02T09:00:00.000Z",
    ]);
    assert.equal(
      url.searchParams.get("or"),
      "(deadline.is.null,deadline.gt.2026-12-02T09:00:00.000Z)",
    );
    const row = scope === "is.null" ? base : privateRows.get(scope!.slice(3));
    assert.ok(row);
    return Response.json([row]);
  });
  const now = Date.parse(time),
    published = await publicActiveRows(now);
  for (const wid of [one, two]) {
    const pool = await radarPool(wid, now, published);
    assert.deepEqual(
      pool.rows.map((row) => row.id),
      [base.id, privateRows.get(wid)!.id],
    );
  }
  assert.equal(
    queries.filter((url) => url.searchParams.get("workspace_id") === "is.null")
      .length,
    1,
  );
});
test("Radar only confirms evidenced open requests, and never invents money or identity", () => {
  const now = Date.parse(time);
  assert.ok(ukProcurement.validate(source));
  assert.ok(activeRequest(base, now));
  const unspecified = ukProcurement.normalize(
    { ...source, tender: { ...source.tender, tenderPeriod: undefined } },
    time,
  )!;
  assert.equal(unspecified.deadline, null);
  assert.equal(activeRequest({ ...base, ...unspecified }, now), true);
  assert.equal(
    activeRequest({ ...base, ...unspecified, status: "unknown" }, now),
    false,
  );
  assert.equal(base.website, null);
  assert.equal(base.budget_status, "unknown");
  assert.equal(base.budget_estimate, null);
  assert.equal(
    base.source_url,
    "https://www.find-tender.service.gov.uk/Notice/000111-2026",
  );
  assert.deepEqual(
    radarScores(base, ["Website redesign"], now).factors.map((f) => f.points),
    [35, 20, 20, 15, 0, 5],
  );
  assert.equal(radarScores(base, [], now).intent, 75);
  const expired = { ...base, deadline: "2026-12-01T00:00:00Z" };
  for (const changed of [
    expired,
    { ...base, status: "closed" as const },
    { ...base, verified_at: null },
    { ...base, source_status: "unverified" as const },
    { ...base, classification: "Commercial activity signal" as const },
  ])
    assert.equal(activeRequest(changed, now), false);
  assert.equal(
    manualClassification("Opening a new location in the county"),
    "Commercial activity signal",
  );
  assert.equal(
    manualClassification("We are seeking Shopify development services."),
    "Explicit buying request",
  );
  assert.equal(
    manualClassification("Slow mobile site"),
    "Website improvement opportunity",
  );
  assert.ok(!matches(expired, filtersSchema.parse({}), [], true, now));
  assert.ok(
    matches(expired, filtersSchema.parse({ only: "saved" }), [], true, now),
  );
  assert.ok(
    !matches(
      base,
      filtersSchema.parse({ currency: "GBP", budgetMin: 20 }),
      [],
      false,
      now,
    ),
  );
  assert.ok(!filtersSchema.safeParse({ budgetMin: 10 }).success);
  assert.ok(
    matches(
      base,
      filtersSchema.parse({
        country: "GB",
        service: "Website redesign",
        location: "leeds",
        minScore: 90,
      }),
      ["website redesign"],
      false,
      now,
    ),
  );
});
test("publication is deduplicated by procurement and later cancellation overrides any former active request", async () => {
  const cancelled = {
    ...source,
    id: "000120-2026",
    date: "2026-12-02T08:00:00Z",
    tag: ["tenderCancellation"],
    tender: { ...source.tender, status: "cancelled" },
  };
  const provider = {
    ...ukProcurement,
    fetch: async (id: string) => {
      assert.equal(id, source.ocid);
      return { releases: [cancelled, source], next: null };
    },
  };
  const verified = await latestNotice(provider, base, time);
  assert.equal(verified.status, "closed");
  assert.equal(
    verified.source_url,
    "https://www.find-tender.service.gov.uk/Notice/000120-2026",
  );
  assert.equal(verified.published_at, new Date(source.date).toISOString());
  assert.ok(
    ukProcurement.rateLimitHandling(new ProviderFailure(429)) >= 3600000,
  );
  const money = ukProcurement.normalize(
    {
      ...source,
      tender: { ...source.tender, value: { amount: 25000, currency: "GBP" } },
    },
    time,
  )!;
  assert.equal(money.budget_estimate, 25000);
  assert.equal(money.budget_max, null);
  assert.equal(money.budget_status, "source estimate");
  const tagOnly = ukProcurement.normalize(
    {
      ...source,
      tender: {
        ...source.tender,
        title: "Vehicle lease",
        description:
          "Bidders must submit your tender using the booking system.",
      },
    },
    time,
  )!;
  assert.equal(tagOnly.service, null);
  assert.equal(tagOnly.classification, "Insufficient evidence");
});
test("private source verification requires an allowed host, exact public quotation and current open request", async () => {
  const url = "https://business.example.org/procurement",
    evidence =
      "We are seeking website redesign services and are accepting proposals.";
  const approved = "business.example.org";
  assert.equal(
    approvedSource("https://www.linkedin.com/jobs", "www.linkedin.com"),
    false,
  );
  assert.equal(
    approvedSource("https://sub.business.example.org/tender", approved),
    false,
  );
  const fixture = (text: string) => async () => ({
    status: 200,
    type: "text/html",
    url,
    declaredBytes: null,
    bytes: Buffer.from(text),
  });
  const ok = await verifyAuthorizedSource(
    url,
    evidence,
    approved,
    fixture("<article>" + evidence + "</article>"),
  );
  assert.deepEqual(ok, {
    classification: "Explicit buying request",
    source_status: "available",
    status: "open",
  });
  assert.equal(
    (
      await verifyAuthorizedSource(
        url,
        evidence,
        approved,
        fixture("<script>" + evidence + "</script>"),
      )
    ).status,
    "unknown",
  );
  assert.equal(
    (
      await verifyAuthorizedSource(
        url,
        evidence,
        approved,
        fixture(evidence + " Applications are closed."),
      )
    ).status,
    "closed",
  );
  await assert.rejects(
    verifyAuthorizedSource(url, evidence, "", fixture(evidence)),
    /authorization/,
  );
});
test("optional AI can select an observed service and exact evidence, and cannot promote a request or disclose private imports", async (t) => {
  const env = {
    AI_API_KEY: "fixture",
    AI_BASE_URL: "https://ai.example.org/v1",
    AI_MODEL: "test",
    RADAR_AI_ENABLED: "true",
  };
  const previous = Object.fromEntries(
    Object.keys(env).map((k) => [k, process.env[k]]),
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, val] of Object.entries(previous)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  });
  const row = {
    ...base,
    summary: "We require Shopify development for our store.",
  };
  let classification = "Public RFP or tender";
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              classification,
              service: "Shopify development",
              evidenceIndex: 1,
            }),
          },
        },
      ],
    }),
  );
  const chosen = await interpretRequest(row);
  assert.equal(chosen.service, "Shopify development");
  assert.equal(chosen.summary, row.summary);
  assert.equal(chosen.deadline, row.deadline);
  classification = "Explicit buying request";
  assert.deepEqual(await interpretRequest(row), row);
  const own = { ...row, source: "manual" as const, workspace_id: randomUUID() };
  assert.deepEqual(await interpretRequest(own), own);
  assert.equal(mock.mock.callCount(), 2);
});
test("the Radar migration preserves isolation, deduplicates converted prospects, and reserves per-workspace credit only for an auditable site", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    const files = readdirSync("supabase/migrations")
      .filter(
        (f) => f.endsWith(".sql") && f <= "20261203100000_buyer_radar.sql",
      )
      .sort();
    for (const file of files)
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    await db.exec(readFileSync("supabase/migrations/20261214101709_international_buyer_sources.sql", "utf8"));
    const u = randomUUID(),
      other = randomUUID();
    await db.query(
      "insert into auth.users values ($1,'owner@test.example'),($2,'other@test.example')",
      [u, other],
    );
    async function first(q: string, args: unknown[] = []) {
      return Object.values(
        (await db.query<Record<string, unknown>>(q, args)).rows[0],
      )[0] as string;
    }
    const a = await first(
        "select id from public.workspaces where owner_id=$1",
        [u],
      ),
      b = await first("select id from public.workspaces where owner_id=$1", [
        other,
      ]);
    const oid = await first(
      "insert into public.radar_opportunities(workspace_id,source,external_id,source_url,title,buyer,classification,status,source_status,evidence) values($1,'manual','case','https://unit.example/tender','Website redesign','Example Buyer','Explicit buying request','unknown','unverified','Owner-provided evidence') returning id",
      [a],
    );
    for (const source of ["ted","pncp"]) {
      const insert = "insert into public.radar_opportunities(workspace_id,source,external_id,source_url,title,classification,status,source_status,evidence) values ($1,$2,'public-case','https://example.org/tender','Website design','Public RFP or tender','open','available','Public notice') returning id";
      await assert.rejects(db.query(insert,[a,source]), /check constraint/);
      assert.ok(await first(insert,[null,source]));
      await assert.rejects(db.query(insert,[null,source]), /unique constraint/);
      await assert.rejects(db.query(insert,[null,"unknown"]), /check constraint/);
    }
    await assert.rejects(
      db.query("select public.radar_save_item($1,$2,true,true)", [a, oid]),
      /Agency plan required/,
    );
    await db.query(
      "update public.subscriptions set status='active',plan_id='agency',expires_at=now()+interval '10 days' where workspace_id in($1,$2)",
      [a, b],
    );
    await assert.rejects(
      db.query("select public.radar_save_item($1,$2,true,true)", [b, oid]),
      /no rows/,
    );
    const pid = await first("select public.radar_save_item($1,$2,true,true)", [
      a,
      oid,
    ]);
    assert.equal(
      await first("select public.radar_save_item($1,$2,true,true)", [a, oid]),
      pid,
    );
    assert.equal(
      await first(
        "select count(*)::int from public.business_evidence where prospect_id=$1",
        [pid],
      ),
      1,
    );
    assert.equal(
      await first("select url from public.prospects where id=$1", [pid]),
      null,
    );
    const credits = await first(
      "select allowance from public.credit_balances where workspace_id=$1",
      [a],
    );
    await assert.rejects(
      db.query("select public.queue_audit($1,$2)", [a, pid]),
    );
    assert.equal(
      await first(
        "select allowance from public.credit_balances where workspace_id=$1",
        [a],
      ),
      credits,
    );
    const lease = await db.query(
      "select * from public.radar_claim_source('uk-ft')",
    );
    assert.equal(lease.rows.length, 1);
    assert.equal(
      (await db.query("select * from public.radar_claim_source('uk-ft')")).rows
        .length,
      0,
    );
    const sid = await first(
      "insert into public.radar_searches(workspace_id,name,filters,frequency,unsubscribe_digest) values($1,'Leeds','{}','daily','digest') returning id",
      [a],
    );
    const alerts = JSON.stringify([
      { id: oid, kind: "new", message: "New request" },
    ]);
    assert.equal(
      await first(
        "select public.radar_finish_digest(id,next_run,$2) from public.radar_searches where id=$1",
        [sid, alerts],
      ),
      1,
    );
    await db.query(
      "update public.radar_searches set next_run=now() where id=$1",
      [sid],
    );
    assert.equal(
      await first(
        "select public.radar_finish_digest(id,next_run,$2) from public.radar_searches where id=$1",
        [sid, alerts],
      ),
      0,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select * from public.radar_opportunities"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.radar_claim_source('uk-ft')"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

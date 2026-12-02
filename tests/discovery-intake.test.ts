import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  publicReviewBrand,
  reviewRequest,
} from "../lib/server/discovery-intake";
import { POST } from "../app/api/review-request/[token]/route";

test("review requests require an explicit opt-in and a public business website", () => {
  const form = {
    business: "Local bakery",
    website: "bakery.example.com",
    email: "Owner@example.com",
    consent: true,
  };
  assert.equal(reviewRequest.parse(form).email, "owner@example.com");
  assert.equal(
    reviewRequest.parse(form).website,
    "https://bakery.example.com/",
  );
  assert.ok(!reviewRequest.safeParse({ ...form, consent: false }).success);
  assert.ok(
    !reviewRequest.safeParse({ ...form, website: "http://127.0.0.1" }).success,
  );
});

test("the public form exposes agency branding and enforces throttling before accepting a submission", async (t) => {
  const wid = randomUUID();
  const token = randomUUID();
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://intake.example.com",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-only",
    RATE_LIMIT_SECRET: "test-only-key-with-enough-length-for-rate-limit",
  };
  const before = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, original] of Object.entries(before)) {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
  });
  let allowed = true;
  let submissions = 0;
  const maximums: number[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const resource = new URL(String(input)).pathname.split("/").pop();
      switch (resource) {
        case "discovery_intake_links":
          return Response.json([{ workspace_id: wid }]);
        case "agency_branding":
          return Response.json([
            { name: "Quarry Studio", color: "#096644", logo_path: null },
          ]);
        case "workspaces":
          return Response.json({ name: "Internal agency name" });
        case "limit_request":
          maximums.push(JSON.parse(String(init?.body)).maximum);
          return Response.json(allowed);
        case "submit_discovery_review":
          assert.equal(JSON.parse(String(init?.body)).consent_given, true);
          submissions++;
          return new Response(null, { status: 204 });
        default:
          throw new Error("Unexpected database request: " + resource);
      }
    },
  );
  assert.deepEqual(await publicReviewBrand(token), {
    name: "Quarry Studio",
    color: "#096644",
    logo: null,
  });
  const submit = (consent: boolean) =>
    POST(
      new Request("https://agency.example.com/api/review-request/" + token, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://agency.example.com",
        },
        body: JSON.stringify({
          business: "Acme",
          website: "acme.example.com",
          email: "owner@example.com",
          consent,
        }),
      }),
      { params: Promise.resolve({ token }) },
    );
  assert.equal((await submit(false)).status, 400);
  assert.equal((await submit(true)).status, 202);
  allowed = false;
  assert.equal((await submit(true)).status, 429);
  assert.deepEqual(maximums, [10, 60, 10]);
  assert.equal(submissions, 1);
});

test("an opted-in review reaches only its agency and converts once without consuming an audit", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key,email text);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
      grant usage on schema auth to authenticated, service_role;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    `);
    for (const file of readdirSync("supabase/migrations")
      .sort()
      .filter((name) => name.endsWith(".sql")))
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    const owner = randomUUID(),
      other = randomUUID();
    async function value(sql: string, args: unknown[] = []) {
      return Object.values(
        (await db.query<Record<string, string>>(sql, args)).rows[0],
      )[0];
    }
    await db.query(
      "insert into auth.users values ($1,'agency@example.com'),($2,'other@example.com')",
      [owner, other],
    );
    const wid = await value("select id from workspaces where owner_id=$1", [
      owner,
    ]);
    const foreign = await value("select id from workspaces where owner_id=$1", [
      other,
    ]);
    await db.exec("set role service_role");
    const token = await value(
      "insert into discovery_intake_links (workspace_id) values ($1) returning token",
      [wid],
    );
    const submit = (consent: boolean) =>
      db.query(
        "select submit_discovery_review($1,'Acme','https://acme.example.com/','Inbox@Example.com',$2)",
        [token, consent],
      );
    await assert.rejects(submit(false), /Consent required/);
    await submit(true);
    await submit(true);
    assert.equal(
      await value("select count(*)::text from discovery_intake_requests"),
      "1",
    );
    assert.equal(await value("select count(*)::text from prospects"), "0");
    const id = await value(
      "select id from discovery_intake_requests where email='inbox@example.com' and consent_version='website-review-follow-up-v1'",
    );
    await assert.rejects(
      db.query("select accept_discovery_review($1,$2)", [foreign, id]),
      /no rows/,
    );
    const prospect = await value("select accept_discovery_review($1,$2)", [
      wid,
      id,
    ]);
    assert.equal(
      await value("select accept_discovery_review($1,$2)", [wid, id]),
      prospect,
    );
    assert.equal(
      await value(
        "select count(*)::text from business_evidence where prospect_id=$1",
        [prospect],
      ),
      "1",
    );
    assert.equal(await value("select count(*)::text from website_audits"), "0");
    await db.query("delete from discovery_intake_links where workspace_id=$1", [
      wid,
    ]);
    await assert.rejects(submit(true), /no rows/);
    assert.equal(
      await value("select count(*)::text from discovery_intake_requests"),
      "1",
    );
    await db.exec("reset role; set role anon");
    await assert.rejects(
      db.query("select * from discovery_intake_requests"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select accept_discovery_review($1,$2)", [wid, id]),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

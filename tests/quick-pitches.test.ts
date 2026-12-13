import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  issueOpportunity,
  verifiedOpportunity,
} from "../lib/server/discovery-market-proof";
import { discoveryQuerySchema } from "../lib/discovery/types";
import { leadAdvice, mapsLink, whatsappLink } from "../lib/discovery/lead";
import {
  contactItems,
  listingRecord,
  visibleContacts,
} from "../lib/server/discovery-contacts";
import { contactDigest } from "../lib/research/contacts-server";
import { directoryListing } from "../lib/server/discovery";
import {
  homepageEvidence,
  rankOpportunities,
} from "../lib/server/discovery-evidence";
import { osmListing } from "../lib/server/discovery-open-map";
import { overtureListing } from "../lib/server/discovery-overture";
import { pitchContent, type PitchOptions } from "../lib/sales/pitch";
import type { AuditResult } from "../lib/intelligence/types";

const checkedAt = "2026-12-13T06:00:00Z";
const search = discoveryQuerySchema.parse({
  industry: "Dentists",
  city: "Austin",
});
const listing = () =>
  osmListing(
    {
      type: "node",
      id: 1234,
      lat: 30.2,
      lon: -97.7,
      tags: {
        name: "Oak Dental",
        "contact:mobile": "+1 (202) 555-0100",
        "contact:email": "INFO@example.org;person@example.org",
        "contact:whatsapp": "+1-202-555-0100",
      },
    },
    search,
    "Austin, TX",
    checkedAt,
  )!;

test("direct contacts require a public source, and saved evidence cannot substitute a guessed number", () => {
  const item = listing();
  assert.deepEqual(
    item.contacts?.map((c) => c.value),
    ["+12025550100", "info@example.org", "https://wa.me/12025550100"],
  );
  assert.equal(
    contactDigest("w", "social", item.contacts![2].value),
    contactDigest("w", "phone", item.contacts![0].value),
  );
  assert.equal(
    whatsappLink("https://wa.me.attacker.test/123456789"),
    undefined,
  );
  assert.equal(whatsappLink("https://wa.me/?text=share"), undefined);
  assert.equal(
    whatsappLink("https://api.whatsapp.com/send?phone=12025550101&text=buy"),
    "https://wa.me/12025550101",
  );
  assert.equal(new URL(mapsLink(item)).searchParams.get("query"), "30.2,-97.7");
  assert.equal(leadAdvice(item).service, "New website development");
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-fixture";
  try {
    const signed = issueOpportunity("one", item);
    assert.equal(
      verifiedOpportunity("one", signed, signed.saveToken!).contacts?.length,
      3,
    );
    assert.throws(
      () =>
        verifiedOpportunity(
          "one",
          { ...signed, contacts: [] },
          signed.saveToken!,
        ),
      /Refresh/,
    );
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
});

test("suppression hides both phone and WhatsApp before a result is signed, and lookup failure hides all contacts", async (t) => {
  const row = listing();
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://local.example.org",
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
  };
  const previous = Object.entries(env).map(
    ([key]) => [key, process.env[key]] as const,
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let available = true;
  const digest = contactDigest("one", "phone", "+12025550100");
  const queries: URL[] = [];
  t.mock.method(globalThis, "fetch", async (arg: RequestInfo | URL) => {
    const url = new URL(arg instanceof Request ? arg.url : String(arg));
    queries.push(url);
    return available
      ? Response.json([{ digest }])
      : Response.json({ message: "Not available" }, { status: 400 });
  });
  const [visible] = await visibleContacts("one", [row]);
  assert.deepEqual(
    visible.contacts?.map((c) => c.kind),
    ["email"],
  );
  assert.equal(queries[0].pathname, "/rest/v1/research_suppressions");
  assert.equal(queries[0].searchParams.get("workspace_id"), "eq.one");
  assert.ok(!queries[0].href.includes("12025550100"));
  available = false;
  assert.equal((await visibleContacts("one", [row]))[0].contacts, undefined);
});

test("Overture and directory listings lead to Maps, with homepage details and grounded service suggestions", () => {
  const place = overtureListing(
    {
      id: "123456789",
      confidence: 0.95,
      "@name": "Café & Co",
      phones: '["+12025550100"]',
      emails: '["owner@example.org","hello@example.org"]',
      websites: '["https://example.org"]',
      addresses: '[{"freeform":"201 Main","locality":"Austin","country":"US"}]',
    },
    search,
    { latitude: 30.2, longitude: -97.7, label: "Austin" },
    checkedAt,
    -97.7,
    30.2,
    "2026-11-18.0",
  )!;
  assert.match(
    new URL(mapsLink(place)).searchParams.get("query")!,
    /Café & Co, 201 Main, Austin/,
  );
  assert.match(place.sourceUrl, /overturemaps/);
  assert.deepEqual(
    place.contacts?.map((c) => c.value),
    ["+12025550100", "hello@example.org"],
  );
  assert.equal(whatsappLink(place.contacts![0].value), undefined);
  const website = homepageEvidence(
    place,
    Buffer.from(
      '<meta name="viewport" content="width=device-width"><a href="tel:+1-202-555-0100">Phone</a><a href="mailto:sales@example.org">Team</a><a href="https://wa.me/12025550111?text=hello">Chat</a>',
    ),
    place.url!,
    checkedAt,
  );
  assert.equal(website.contacts?.length, 4);
  assert.equal(
    website.contacts?.find((c) => c.kind === "phone")?.source_url,
    place.url,
  );
  assert.equal(leadAdvice(website).service, "SEO services");
  const google = directoryListing(
    {
      title: "Test",
      phone: "+12025550102",
      place_id: "ChIJ1234",
      url: place.url,
    },
    search,
    checkedAt,
  )!;
  assert.equal(mapsLink(google), google.sourceUrl);
  assert.deepEqual(
    google.contacts?.map((c) => c.kind),
    ["phone"],
  );
  assert.equal(
    rankOpportunities([{ ...google, id: "first", contacts: [] }, google])[0],
    google,
  );
});

test("quick pitch transactions isolate workspaces, preserve removals and reuse credits and edited designs", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  await db.exec(readFileSync("supabase/install-fresh.sql", "utf8"));
  const scalar = async <T = string>(sql: string, args: unknown[] = []) =>
    Object.values((await db.query<Record<string, T>>(sql, args)).rows[0])[0];
  const owner = randomUUID(),
    other = randomUUID();
  await db.query(
    "insert into auth.users values ($1,'one@example.org'),($2,'two@example.org')",
    [owner, other],
  );
  const wid = await scalar("select id from workspaces where owner_id=$1", [
    owner,
  ]);
  const foreign = await scalar("select id from workspaces where owner_id=$1", [
    other,
  ]);
  assert.equal(
    await scalar(
      "select has_function_privilege('authenticated','public.start_quick_pitch(uuid,uuid,uuid,text,jsonb,integer)','execute')",
    ),
    false,
  );
  assert.equal(
    await scalar(
      "select has_table_privilege('anon','public.quick_pitches','select')",
    ),
    false,
  );
  await db.exec("set role service_role");
  const item = listing(),
    contacts = contactItems(wid, item.contacts!);
  const save = () =>
    scalar("select save_discovery_lead($1,$2,$3)->>'prospectId'", [
      wid,
      JSON.stringify(listingRecord(item)),
      JSON.stringify(contacts),
    ]);
  const pid = await save();
  assert.ok(pid);
  assert.equal(await save(), pid);
  await db.query(
    "delete from discovery_saved where workspace_id=$1 and listing_id=$2",
    [wid, item.id],
  );
  assert.equal(await save(), pid);
  assert.equal(await scalar("select count(*)::int from prospect_contacts"), 3);
  assert.equal(
    await scalar("select last_contact_check from prospects where id=$1", [pid]),
    null,
  );
  assert.equal(
    await scalar("select opportunity ? 'contacts' from discovery_saved"),
    false,
  );
  await db.query("select suppress_research_digest($1,$2)", [
    wid,
    contacts[0].digest,
  ]);
  await save();
  assert.equal(await scalar("select count(*)::int from prospect_contacts"), 1);
  const opts: PitchOptions = {
    template: "New website development",
    price: 900,
    currency: "USD",
    timeline: "3 weeks",
  };
  const start = (
    rid: string,
    website: string | null,
    credits: number,
    workspace = wid,
  ) =>
    scalar<string | null>(
      "select start_quick_pitch($1,$2,$3,$4,$5,$6)->>'audit_id'",
      [workspace, rid, pid, website, JSON.stringify(opts), credits],
    );
  const finish = (
    rid: string,
    content: ReturnType<typeof pitchContent>,
    workspace = wid,
  ) =>
    scalar("select finish_quick_pitch($1,$2,$3,$4,$5,$6)", [
      workspace,
      rid,
      content.design ? JSON.stringify(content.design) : null,
      JSON.stringify(content.doc),
      JSON.stringify(content.parts),
      content.message,
    ]);
  const rid = randomUUID(),
    brand = { name: "Fixture agency" };
  await assert.rejects(start(rid, null, 0, foreign), /no rows/);
  assert.equal(await start(rid, null, 0), null);
  const noSite = pitchContent(opts, item, brand, null);
  assert.match(noSite.message, /appointment/);
  assert.doesNotMatch(JSON.stringify(noSite), /observed|audit/i);
  await assert.rejects(finish(rid, noSite, foreign), /no rows/);
  const standalone = await finish(rid, noSite);
  assert.equal(await finish(rid, noSite), standalone);
  assert.equal(await scalar("select count(*)::int from website_audits"), 0);
  assert.equal(
    await scalar(
      "select count(*)::int from outreach_drafts where proposal_id=$1 and audit_id is null",
      [standalone],
    ),
    1,
  );
  assert.equal(
    await scalar(
      "select count(*)::int from proposals where status='draft' and price=900 and timeline='3 weeks' and audit_id is null",
    ),
    1,
  );
  assert.equal(
    await scalar("select count(*)::int from proposal_share_links"),
    0,
  );
  assert.equal(
    await scalar("select status from prospects where id=$1", [pid]),
    "Pitch ready",
  );
  const site = "https://example.org/";
  await db.query("select set_research_website($1,$2,$3)", [wid, pid, site]);
  await db.query("update credit_balances set extra=2 where workspace_id=$1", [
    wid,
  ]);
  opts.template = "SEO services";
  const id = randomUUID();
  await assert.rejects(start(id, null, 0), /website changed/);
  await assert.rejects(start(id, site, 0), /approval required/);
  const aid = await start(id, site, 1);
  assert.ok(aid);
  assert.equal(await start(id, site, 1), aid);
  await assert.rejects(finish(id, noSite), /Audit not ready/);
  const audit = {
    url: site,
    raw: {},
    observedAt: checkedAt,
    findings: [],
    recommendations: { summary: "No measured issue", opportunities: [] },
  } as unknown as AuditResult;
  await db.query(
    "update website_audits set status='completed',result=$1 where id=$2",
    [JSON.stringify(audit), aid],
  );
  await db.query("select save_redesign($1,$2,$3)", [
    wid,
    aid,
    JSON.stringify({ headline: "Preserve my edit" }),
  ]);
  const content = pitchContent(opts, item, brand, audit);
  const offer = await finish(id, content);
  assert.equal(await finish(id, content), offer);
  assert.equal(
    await scalar("select title from redesign_projects where audit_id=$1", [
      aid,
    ]),
    "Preserve my edit",
  );
  assert.equal(
    await scalar(
      "select count(*)::int from outreach_drafts where proposal_id=$1 and audit_id=$2",
      [offer, aid],
    ),
    1,
  );
  assert.equal(
    await scalar(
      "select count(*)::int from proposal_sections where proposal_id=$1",
      [offer],
    ),
    content.parts.length,
  );
  assert.equal(await start(randomUUID(), site, 0), aid);
  assert.equal(
    await scalar(
      "select count(*)::int from credit_transactions where amount=-1",
    ),
    1,
  );
});

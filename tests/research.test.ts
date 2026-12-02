import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { isBusinessResearchHost } from "../lib/research/business-host";
import { inspectHtml, deriveFindings } from "../lib/intelligence/observations";
import { defaultRecommendations } from "../lib/intelligence/generate";
import { scoreOpportunity } from "../lib/intelligence/score";
import {
  compareAudits,
  comparisonSection,
  researchScores,
  executiveSummary,
  findingArea,
} from "../lib/research/intelligence";
import {
  contactDigest,
  extractBusinessContacts,
} from "../lib/research/contacts-server";
import {
  emptyResearchFilters,
  matchesResearchFilters,
} from "../lib/discovery/research-filters";
import type { AuditResult } from "../lib/intelligence/types";
import type { Opportunity } from "../lib/discovery/types";

test("a no-website listing promotes once at the prospect limit and keeps its identity when a website is found", async () => {
  const db = new PGlite(),
    owner = randomUUID(),
    other = randomUUID();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    grant usage on schema auth to authenticated,service_role;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    for (const file of readdirSync("supabase/migrations")
      .filter(
        (n) =>
          n.endsWith(".sql") && n <= "20261203100100_prospect_research.sql",
      )
      .sort())
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    const scalar = async (sql: string, values: unknown[]) =>
      Object.values(
        (await db.query<Record<string, unknown>>(sql, values)).rows[0],
      )[0];
    await db.query(
      "insert into auth.users values ($1,'a@example.test'),($2,'b@example.test')",
      [owner, other],
    );
    const wid = await scalar("select id from workspaces where owner_id=$1", [
        owner,
      ]),
      otherWid = await scalar("select id from workspaces where owner_id=$1", [
        other,
      ]);
    await db.exec("set role service_role");
    const listing = {
      id: "osm:1",
      name: "Roofing",
      industry: "Roofing",
      source: "openstreetmap",
      url: null,
      checkedAt: "2026-12-02T12:00:00Z",
    };
    for (const id of ["osm:1", "osm:2", "osm:3"])
      await db.query("select save_researched_opportunity($1,$2)", [
        wid,
        JSON.stringify({ ...listing, id }),
      ]);
    await assert.rejects(
      db.query("select research_saved_business($1,'osm:1')", [otherWid]),
      /not found/,
    );
    const pid = await scalar("select research_saved_business($1,'osm:1')", [
      wid,
    ]);
    assert.equal(
      await scalar("select research_saved_business($1,'osm:1')", [wid]),
      pid,
    );
    assert.equal(
      await scalar("select url from prospects where id=$1", [pid]),
      null,
    );
    assert.deepEqual(
      await scalar("select save_researched_opportunity($1,$2)", [
        wid,
        JSON.stringify({
          ...listing,
          url: "https://roof.example.org/",
          checkedAt: "2026-12-03T12:00:00Z",
        }),
      ]),
      { id: "osm:1", prospectId: pid },
    );
    assert.equal(
      await scalar("select url from prospects where id=$1", [pid]),
      "https://roof.example.org/",
    );
    await assert.rejects(
      db.query("select add_prospect($1,$2)", [
        wid,
        JSON.stringify({ name: "Excess", url: "https://over.example.org/" }),
      ]),
      /Prospect limit/,
    );
  } finally {
    await db.close();
  }
});

const day = "2026-12-02T12:00:00.000Z",
  url = "https://example.org/";
function snapshot(html: string): AuditResult {
  const { raw } = inspectHtml(Buffer.from(html), url),
    findings = deriveFindings(raw, url);
  return {
    version: "test",
    raw,
    url,
    observedAt: day,
    findings,
    technologies: raw.technologyEvidence,
    advertising: {
      status: "Advertising activity unknown",
      source: url,
      observedAt: day,
      confidence: "low",
    },
    score: scoreOpportunity(findings, [], "Advertising activity unknown"),
    recommendations: defaultRecommendations(findings, "Business"),
    usage: [],
    limitations: [],
  };
}
test("research extracts business contact evidence and ignores personal or unsupported links", () => {
  assert.equal(
    isBusinessResearchHost(new URL("https://www.linkedin.com/company/fixture")),
    false,
  );
  assert.equal(
    isBusinessResearchHost(
      new URL("https://linkedin.com.business.example.org/"),
    ),
    true,
  );
  const html =
    '<a href="mailto:quote@not-a-role.org">Mail</a><a href="mailto:info@example.org?subject=Hi">Office</a><a href="mailto:person@example.org">Person</a><a href="tel:+1-202-555-0123">Call</a><a href="/contact/?x=1">Contact</a><a href="https://linkedin.com/in/private">Person</a><a href="https://linkedin.com/company/office">Company</a><a href="http://127.0.0.1/contact">Link</a>';
  const rows = extractBusinessContacts(Buffer.from(html), url, day);
  assert.deepEqual(
    rows.map((c) => c.kind),
    ["email", "phone", "contact_page", "social"],
  );
  assert.equal(rows[0].value, "info@example.org");
  assert.equal(rows[2].value, "https://example.org/contact/");
  assert.ok(rows.every((r) => r.source_url === url && r.observed_at === day));
  assert.equal(
    contactDigest("a", "email", "INFO@example.org "),
    contactDigest("a", "email", "info@example.org"),
  );
  assert.notEqual(
    contactDigest("b", "email", "info@example.org"),
    contactDigest("a", "email", "info@example.org"),
  );
});
test("competitor comparisons use measured evidence and keep unobserved performance and reviews unknown", () => {
  const base = snapshot(
      '<title>Roofing</title><form><input name="property"></form>',
    ),
    other = snapshot(
      '<title>Roofer</title><a href="/book">Book a visit</a><a href="/services/repairs">Repairs</a><script src="/wp-content/plugins/woocommerce/index.js"></script>',
    );
  const s = { id: "own", name: "Primary", url, date: day, audit: base },
    p = {
      id: "peer",
      name: "Peer",
      url: "https://peer.example.org",
      date: day,
      audit: other,
      reviews: 12,
    };
  const report = compareAudits(s, [p]);
  assert.deepEqual(
    report.rows.find((r) => r.label === "Public review count")?.values,
    [null, 12],
  );
  assert.deepEqual(
    report.rows.find((r) => r.label.startsWith("Mobile performance"))?.values,
    [null, null],
  );
  assert.deepEqual(
    report.rows.find((r) => r.label.startsWith("Linked service"))?.values,
    [0, 1],
  );
  assert.match(report.weaknesses.join(" "), /Booking links/);
  assert.match(comparisonSection(report), /Unknown/);
  assert.throws(() => compareAudits(s, [s]));
  assert.ok(
    other.technologies.some(
      (t) => t.name === "WooCommerce" && t.confidence === "medium",
    ),
  );
  assert.match(executiveSummary(base), /Start with/);
  assert.equal(
    findingArea({ id: "contact", category: "Conversion" }),
    "Business inquiries",
  );
  assert.equal(
    researchScores(null, [], [], null).every((score) => score.value === null),
    true,
  );
  assert.equal(
    researchScores(base, [], [], null).find(
      (score) => score.label === "Buyer intent",
    )?.value,
    null,
  );
});
test("advanced filters do not turn missing homepage, review or speed measurements into findings", () => {
  const item = { evidence: [], reviewCount: null } as unknown as Opportunity;
  assert.equal(matchesResearchFilters(item, emptyResearchFilters), true);
  for (const filter of [
    { minReviews: "1" },
    { performance: "50" },
    { issue: "booking" },
    { contact: "absent" },
    { technology: "Shopify" },
    { activity: "yes" },
  ])
    assert.equal(
      matchesResearchFilters(item, { ...emptyResearchFilters, ...filter }),
      false,
    );
  const measured = {
    ...item,
    pageSignals: {
      technologies: ["Shopify"],
      contact: false,
      booking: false,
      viewport: true,
      mobileScore: null,
      checkedAt: day,
      inspectedUrl: url,
    },
  };
  assert.equal(
    matchesResearchFilters(measured, {
      ...emptyResearchFilters,
      issue: "booking",
      technology: "Shopify",
      contact: "absent",
    }),
    true,
  );
  assert.equal(
    matchesResearchFilters(
      measured,
      { ...emptyResearchFilters, performance: "50" },
      {
        performance: 61,
        service: [],
        category: [],
        technology: [],
        advertising: null,
      },
    ),
    false,
  );
});
test("research migration isolates tenants, enforces suppression, and dispatches follow-ups only once", async () => {
  const db = new PGlite(),
    sql = readFileSync(
      "supabase/migrations/20261203100100_prospect_research.sql",
      "utf8",
    );
  const wid = randomUUID(),
    other = randomUUID(),
    pid = randomUUID(),
    peer = randomUUID(),
    foreign = randomUUID(),
    report = randomUUID(),
    proposal = randomUUID(),
    digest = contactDigest(wid, "email", "info@example.org");
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
        create schema private;
        create table workspaces(id uuid primary key);
      create table businesses(id uuid primary key,workspace_id uuid,url text);
      create table prospects(id uuid primary key, workspace_id uuid, business_id uuid, name text default 'Test',url text,tags text[] default '{}',unique(workspace_id,id));
      create table proposals(id uuid primary key,workspace_id uuid,prospect_id uuid,status text);
      create table proposal_sections(proposal_id uuid,workspace_id uuid,position int,key text,title text,body text,enabled boolean,unique(proposal_id,position));
      create table notifications(workspace_id uuid,title text,body text);`);
    await db.exec(sql);
    await db.exec(sql);
    await db.query("insert into workspaces values($1),($2)", [wid, other]);
    await db.query(
      "insert into prospects(id,workspace_id) values($1,$2),($3,$2),($4,$5)",
      [pid, wid, peer, foreign, other],
    );
    const scalar = async (q: string, params: unknown[]) =>
      Object.values(
        (await db.query<Record<string, unknown>>(q, params)).rows[0],
      )[0];
    const record = (w: string, p: string) =>
      scalar("select record_research_contacts($1,$2,$3,now())", [
        w,
        p,
        JSON.stringify([
          {
            kind: "email",
            value: "info@example.org",
            digest,
            source_url: url,
            verification: "observed",
          },
        ]),
      ]);
    assert.equal(await record(wid, pid), 1);
    assert.equal(await record(wid, peer), 1);
    await assert.rejects(record(other, pid), /not found/);
    await db.query("select suppress_research_digest($1,$2)", [wid, digest]);
    assert.equal(await record(wid, pid), 0);
    assert.equal(
      await scalar(
        "select count(*)::int from prospect_contacts where workspace_id=$1",
        [wid],
      ),
      0,
    );
    await assert.rejects(
      db.query("select add_research_tag($1,$2,$3)", [
        wid,
        [pid, foreign],
        "Priority",
      ]),
      /not found/,
    );
    await db.query("select add_research_tag($1,$2,$3)", [
      wid,
      [pid, peer],
      "Priority",
    ]);
    await db.query("select add_research_tag($1,$2,$3)", [
      wid,
      [pid],
      "Priority",
    ]);
    assert.deepEqual(
      await scalar("select tags from prospects where id=$1", [pid]),
      ["Priority"],
    );
    await db.query(
      "insert into competitor_reports(id,workspace_id,prospect_id,fingerprint,report) values($1,$2,$3,'hash','{}')",
      [report, wid, pid],
    );
    await db.query("insert into proposals values($1,$2,$3,'draft')", [
      proposal,
      wid,
      pid,
    ]);
    for (const content of ["First", "Second"])
      await db.query("select attach_competitor_report($1,$2,$3,$4,$5)", [
        wid,
        pid,
        report,
        proposal,
        content,
      ]);
    assert.equal(
      await scalar("select body from proposal_sections where proposal_id=$1", [
        proposal,
      ]),
      "Second",
    );
    await db.query("update proposals set status='published' where id=$1", [
      proposal,
    ]);
    await assert.rejects(
      db.query("select attach_competitor_report($1,$2,$3,$4,'Third')", [
        wid,
        pid,
        report,
        proposal,
      ]),
      /not found/,
    );
    await db.query(
      "update prospects set follow_up_at=now()-interval '1 minute' where id=$1",
      [pid],
    );
    assert.equal(
      await scalar("select dispatch_research_reminders($1)", [null]),
      1,
    );
    assert.equal(
      await scalar("select dispatch_research_reminders($1)", [null]),
      0,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select * from prospect_contacts"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select suppress_research_digest($1,$2)", [wid, digest]),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

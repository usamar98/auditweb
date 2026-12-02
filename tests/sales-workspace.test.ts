import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { conceptHtml } from "../lib/sales/concept-html";
import { optOutToken, verifyOptOutToken } from "../lib/sales/opt-out";
import { salesTermsInput } from "../lib/sales/terms-server";
import {
  makeOutreach,
  makeProposal,
  makeRedesign,
} from "../lib/intelligence/generate";
import type { AuditResult } from "../lib/intelligence/types";

test("service drafts, concepts, and proposal templates carry observed evidence and editable commercial terms", () => {
  const finding = {
    id: "a",
    evidence: "The main contact form has four unlabeled fields",
    service: "Accessibility",
    pageUrl: "https://business.example/quote",
    title: "Form labels",
    category: "Accessibility",
    severity: "high",
    recommendation: "Add field labels.",
  };
  const input = {
    audit: {
      url: finding.pageUrl,
      raw: {},
      observedAt: "2026-12-01",
      recommendations: {
        opportunities: [
          {
            findingId: "a",
            impact: "Review the inquiry form.",
            action: "Add field labels.",
          },
        ],
        summary: "Review the form labels.",
      },
      findings: [finding],
    } as unknown as AuditResult,
    businessName: "Example",
    location: "Austin",
    industry: "Roofing",
  };
  assert.match(
    makeOutreach({ ...input, format: "RFP response outline" }),
    /four unlabeled fields/,
  );
  assert.match(
    makeOutreach({ ...input, format: "Meeting introduction" }),
    /today's discussion/,
  );
  const proposal = makeProposal({
    ...input,
    template: "WordPress maintenance",
  });
  assert.match(proposal.title, /WordPress maintenance/);
  assert.match(
    proposal.sections.find((s) => s.key === "deliverables")!.body,
    /backup/,
  );
  const concept = makeRedesign({
    ...input,
    direction: "services",
    audience: "local property managers",
    service: "Roof repairs",
    conversion: "Get a quote",
    brandColor: "#245322",
  });
  assert.equal(concept.color, "#245322");
  assert.match(concept.description, /Austin/);
  assert.equal(concept.cta, "Get a quote");
  const html = conceptHtml(
    { ...concept, headline: "<script>alert(1)</script>" },
    "Example",
  );
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>"));
  const terms = {
    id: randomUUID(),
    enabled: true,
    reviewed: true,
    terms: "Scope",
    packages: [],
    depositUrl: "https://pay.example.com/invoice",
  };
  assert.ok(salesTermsInput.safeParse(terms).success);
  for (const depositUrl of [
    "javascript:alert(1)",
    "http://checkout.example.org",
    "https://localhost/payment",
    "https://user:pass@outside.example.org",
  ])
    assert.equal(
      salesTermsInput.safeParse({ ...terms, depositUrl }).success,
      false,
    );
});
test("opt-out links bind both the workspace and hashed mailbox", (t) => {
  const old = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-fixture-signer";
  t.after(() => {
    if (old === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = old;
  });
  const wid = randomUUID(),
    digest = "a".repeat(64),
    token = optOutToken(wid, digest);
  assert.deepEqual(verifyOptOutToken(token), { wid, digest });
  assert.throws(() => verifyOptOutToken(token.replace(digest, "b".repeat(64))));
  assert.throws(() => verifyOptOutToken(token.replace(wid, randomUUID())));
});
test("proposal responses are scoped, revision-bound and idempotent with read-only commercial receipts", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create table public.workspaces(id uuid primary key);create table public.proposals(id uuid primary key,workspace_id uuid,status text,title text,currency text,price numeric,timeline text);
    create table public.redesign_projects(id uuid primary key);create table public.proposal_email_requests(id uuid primary key);
    create table public.proposal_share_links(proposal_id uuid,workspace_id uuid,token_hash text,revoked_at timestamptz);
    create table public.proposal_sections(proposal_id uuid,workspace_id uuid,key text,title text,body text,position int,enabled boolean);
    create table public.proposal_events(workspace_id uuid,proposal_id uuid,event text);create table public.notifications(workspace_id uuid,title text,body text);
    grant all on all tables in schema public to service_role;`);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261203100200_studio_proposals.sql",
      "utf8",
    ),
  );
  const wid = randomUUID(),
    id = randomUUID();
  await db.query("insert into workspaces values ($1)", [wid]);
  await db.query(
    "insert into proposals values ($1,$2,'published','Example','USD',500,'Two weeks',$3)",
    [
      id,
      wid,
      JSON.stringify({
        enabled: true,
        packages: [{ name: "Good", price: 350, scope: "Fix the form" }],
        terms: "Quoted scope",
        depositUrl: "https://deposit.example/1",
      }),
    ],
  );
  await db.query(
    "insert into proposal_share_links values ($1,$2,'hash',null)",
    [id, wid],
  );
  await db.query(
    "insert into proposal_sections values ($1,$2,'pricing','Price','Investment',1,true),($1,$2,'internal','Private','SECRET',2,false)",
    [id, wid],
  );
  await db.exec("set role authenticated");
  await assert.rejects(
    db.query("select public.proposal_offer_state($1,$2,'hash')", [wid, id]),
    /permission denied/,
  );
  await db.exec("reset role;set role service_role");
  const state = async (hash = "hash") =>
    (
      await db.query<{
        state: {
          revision: string;
          offer: { sections: unknown[] };
          decision: string;
          depositUrl: string | null;
        } | null;
      }>("select proposal_offer_state($1,$2,$3) state", [wid, id, hash])
    ).rows[0].state!;
  const original = await state();
  assert.equal(original.depositUrl, null);
  assert.equal(original.offer.sections.length, 1);
  await assert.rejects(
    db.query("select proposal_offer_state($1,$2,'hash')", [randomUUID(), id]),
    /not found/,
  );
  const respond = (v: string, choice: string, pkg: string | null) =>
    db.query("select respond_to_proposal($1,$2,'hash',$3,$4,$5)", [
      wid,
      id,
      v,
      choice,
      pkg,
    ]);
  await assert.rejects(
    respond(original.revision, "accepted", "Other"),
    /current package/,
  );
  await respond(original.revision, "accepted", "Good");
  await respond(original.revision, "accepted", "Good");
  assert.equal((await state()).depositUrl, "https://deposit.example/1");
  assert.equal(
    (
      await db.query<{ n: number }>(
        "select count(*)::int n from proposal_events",
      )
    ).rows[0].n,
    1,
  );
  await assert.rejects(
    respond(original.revision, "declined", null),
    /already recorded/,
  );
  await db.query("update proposals set price=750 where id=$1", [id]);
  const next = await state();
  assert.notEqual(next.revision, original.revision);
  assert.equal(next.decision, null);
  await assert.rejects(
    respond(original.revision, "accepted", "Good"),
    /Offer changed/,
  );
  await respond(next.revision, "declined", null);
  assert.equal((await state()).depositUrl, null);
  await db.exec(
    "update proposal_sections set enabled=false where key='pricing'",
  );
  assert.equal(await state(), null);
  await db.exec("update proposal_share_links set revoked_at=now()");
  await assert.rejects(state(), /not found/);
});

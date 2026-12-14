import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  nextAction,
  type PipelineLead,
} from "../components/workspace/lead-next-step";

test("lead actions prioritize closed deals, reminders, pending work and existing pitches", () => {
  const p: PipelineLead = {
    id: "one",
    name: "Oak",
    url: null,
    status: "Discovered",
    created_at: "2026-12-02",
  };
  const now = Date.parse("2026-12-14");
  const title = (values: Partial<PipelineLead>) =>
    nextAction({ ...p, ...values }, now)?.title;
  assert.equal(title({}), "Verify website");
  assert.equal(title({ url: "https://example.org" }), undefined);
  assert.equal(
    title({ proposal_id: "pitch", proposal_status: "published" }),
    "Share pitch",
  );
  assert.equal(
    title({ proposal_id: "pitch", pending_id: "request" }),
    "Pitch progress",
  );
  assert.equal(
    title({ proposal_id: "pitch", follow_up_at: "2026-12-13" }),
    "Follow up",
  );
  assert.equal(
    title({ status: "Won", follow_up_at: "2026-12-13" }),
    "View history",
  );
});

test("delivery, replies, reminders, dashboard totals and pipeline access", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  await db.exec(readFileSync("supabase/install-fresh.sql", "utf8"));
  const scalar = async (sql: string, params: unknown[] = []) =>
    Object.values(
      (await db.query(sql, params)).rows[0] as Record<string, unknown>,
    )[0];
  await db.exec(
    "insert into auth.users values(gen_random_uuid(),'testing@example.org')",
  );
  const wid = await scalar("select id from workspaces");
  const id = await scalar("select add_prospect($1,$2)", [
    wid,
    JSON.stringify({ name: "Oak", url: "https://oak.example.org" }),
  ]);
  const proposal = async () =>
    scalar(
      "insert into proposals(workspace_id,prospect_id,title,price,status) values($1,$2,'Quote',250,'published') returning id",
      [wid, id],
    );
  const profile = async () =>
    (
      await db.query<{
        status: string;
        follow_up_at: Date | null;
        follow_up_proposal_id: string | null;
      }>(
        "select status,follow_up_at,follow_up_proposal_id from prospects where id=$1",
        [id],
      )
    ).rows[0];
  const row = async () =>
    (
      await db.query<{
        ready: boolean;
        due: boolean;
        engagement: string | null;
      }>("select * from lead_pipeline where id=$1 and workspace_id=$2", [
        id,
        wid,
      ])
    ).rows[0];
  assert.equal(
    await scalar(
      "select has_table_privilege('authenticated','lead_pipeline','select')",
    ),
    false,
  );
  assert.equal(
    await scalar(
      "select has_function_privilege('anon','mark_proposal_sent(uuid,uuid)','execute')",
    ),
    false,
  );
  await db.exec("set role service_role");
  assert.equal((await row()).ready, true);
  const first = await proposal();
  assert.equal((await row()).ready, false);
  assert.equal(
    await scalar("select mark_proposal_sent($1,$2)", [randomUUID(), first]),
    false,
  );
  await db.query(
    "insert into proposal_events(workspace_id,proposal_id,event) values($1,$2,'viewed')",
    [wid, first],
  );
  assert.equal((await row()).engagement, "viewed");
  assert.equal((await profile()).follow_up_at, null);
  await db.query(
    "insert into proposal_email_requests(workspace_id,request_id,proposal_id,fingerprint,consent_version) values($1,gen_random_uuid(),$2,repeat('x',64),'requested-proposal-v1')",
    [wid, first],
  );
  assert.equal((await profile()).follow_up_at, null);
  await db.query(
    "update proposal_email_requests set accepted_at=now() where proposal_id=$1",
    [first],
  );
  const sent = await profile();
  assert.equal(sent.status, "Contacted");
  assert.equal(sent.follow_up_proposal_id, first);
  assert.ok(
    Math.abs(
      new Date(String(sent.follow_up_at)).getTime() - Date.now() - 3 * 86400000,
    ) < 10000,
  );
  assert.equal(
    await scalar("select mark_proposal_sent($1,$2)", [wid, first]),
    false,
  );
  assert.deepEqual(await profile(), sent);
  const respond = (proposalId: unknown, decision: string) =>
    db.query(
      `insert into proposal_responses(workspace_id,proposal_id,revision,decision,package_name,agreed_terms)
    values ($1,$2,'revision',$3,'Premium','{"currency":"EUR","price":250,"packages":[{"name":"Premium","price":850}]}')`,
      [wid, proposalId, decision],
    );
  await respond(first, "accepted");
  assert.equal((await profile()).status, "Replied");
  assert.equal((await profile()).follow_up_at, null);

  await db.exec(
    "update prospects set status='Qualified',follow_up_at=now()+interval '8 days'",
  );
  const custom = (await profile()).follow_up_at;
  const second = await proposal();
  await db.query(
    "insert into proposal_share_links(workspace_id,proposal_id,token_hash) values ($1,$2,'hash')",
    [wid, second],
  );
  await db.query(
    "insert into proposal_telegram_delivery(proposal_id,share_hash,state) values ($1,'hash','sending')",
    [second],
  );
  await db.exec("update proposal_telegram_delivery set state='uncertain'");
  assert.equal((await profile()).status, "Qualified");
  await db.exec("update proposal_telegram_delivery set state='accepted'");
  assert.equal((await profile()).status, "Contacted");
  assert.deepEqual((await profile()).follow_up_at, custom);
  await respond(second, "declined");
  assert.deepEqual((await profile()).follow_up_at, custom);
  await db.exec("update prospects set status='Won'");
  assert.equal((await profile()).follow_up_at, null);
  assert.equal(
    await scalar(
      "select amount::int from won_deal_totals($1) where currency='EUR'",
      [wid],
    ),
    850,
  );
  assert.equal(
    await scalar("select count(*)::int from won_deal_totals($1)", [
      randomUUID(),
    ]),
    0,
  );

  await db.exec("update prospects set status='Qualified'");
  const third = await proposal();
  assert.equal(
    await scalar("select mark_proposal_sent($1,$2)", [wid, third]),
    true,
  );
  await db.exec("update prospects set follow_up_at=now()-interval '1 minute'");
  assert.equal((await row()).due, true);
  assert.equal((await profile()).follow_up_proposal_id, null);
  await db.exec("update prospects set status='Lost'");
  assert.equal(
    await scalar("select dispatch_research_reminders($1)", [wid]),
    0,
  );
  assert.equal((await profile()).follow_up_at, null);
});

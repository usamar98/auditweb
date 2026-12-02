import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test, { type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";

type DeliveryBaseline = "discover-only" | "missing-email" | "complete";
async function verifyUpgrade(t: TestContext, baseline: DeliveryBaseline) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  for (const filename of readdirSync("supabase/migrations")
    .filter((name) => name.endsWith(".sql") && name < "20261203100000")
    .sort()) {
    if (baseline === "discover-only" && filename >= "20261202150000") continue;
    if (
      baseline === "missing-email" &&
      filename.endsWith("_proposal_email.sql")
    )
      continue;
    await db.exec(readFileSync("supabase/migrations/" + filename, "utf8"));
  }
  const owner = randomUUID(),
    proposal = randomUUID(),
    email = randomUUID();
  const digest = createHash("sha256").update(randomUUID()).digest("hex");
  await db.query(
    "insert into auth.users values ($1,'owner@example.test'), ($2,'free@example.test')",
    [owner, randomUUID()],
  );
  const {
    rows: [workspace],
  } = await db.query<{ id: string }>(
    "select id from workspaces where owner_id=$1",
    [owner],
  );
  const wid = workspace.id;
  const {
    rows: [purchase],
  } = await db.query<{ result: string }>(
    "select fulfill_lifetime($1,'upgrade-event','upgrade-payment',$2) as result",
    [wid, Date.parse("2026-12-15T00:00:00Z") / 1000],
  );
  assert.equal(purchase.result, "granted");
  await db.query("update credit_balances set extra=7 where workspace_id=$1", [
    wid,
  ]);
  const {
    rows: [prospect],
  } = await db.query<{ id: string }>("select add_prospect($1,$2) as id", [
    wid,
    JSON.stringify({
      name: "Existing client",
      url: "https://existing.example",
    }),
  ]);
  const {
    rows: [audit],
  } = await db.query<{ id: string }>("select queue_audit($1,$2)->>'id' as id", [
    wid,
    prospect.id,
  ]);
  await db.query(
    "update website_audits set status='completed',result='{}' where id=$1",
    [audit.id],
  );
  await db.query(
    "insert into proposals(id,workspace_id,audit_id,prospect_id,title,price) values($1,$2,$3,$4,'Existing offer',750)",
    [proposal, wid, audit.id, prospect.id],
  );
  if (baseline === "discover-only") {
    await db.query("select share_proposal($1,$2,$3)", [wid, proposal, digest]);
  } else {
    await db.query(
      "select set_proposal_delivery_link($1,$2,$3,'old-encrypted-token')",
      [wid, proposal, digest],
    );
    await db.query("select proposal_telegram_step($1,$2,$3,'invite',$4)", [
      wid,
      proposal,
      digest,
      digest,
    ]);
  }
  const createRequest = (id: string, fingerprint: string) =>
    db.query(
      "insert into proposal_email_requests(workspace_id,proposal_id,request_id,fingerprint,consent_version) values($1,$2,$3,$4,'requested-proposal-v1')",
      [wid, proposal, id, fingerprint],
    );
  if (baseline === "complete") await createRequest(email, digest);
  else
    assert.deepEqual(
      (
        await db.query(
          "select to_regclass('public.proposal_email_requests') as missing",
        )
      ).rows,
      [{ missing: null }],
    );

  const snapshot = async () => {
    const statements = [
      "select id,owner_id,(active_plan(id)).id as plan,billing_state(id) as billing from workspaces order by id",
      "select * from credit_balances order by workspace_id",
      "select * from credit_transactions order by id",
      "select * from payments order by id",
      "select id,workspace_id,name,url from prospects order by id",
      "select id,workspace_id,prospect_id,status,result from website_audits order by id",
      "select id,status,title,price,currency from proposals order by id",
      "select id,workspace_id,proposal_id,token_hash,revoked_at,created_at,updated_at,to_jsonb(link)->>'owner_token_ciphertext' as envelope from proposal_share_links link order by id",
    ];
    return Promise.all(
      statements.map(async (sql) => (await db.query(sql)).rows),
    );
  };
  const before = await snapshot();
  await db.exec(
    readFileSync("supabase/upgrade-client-acquisition.sql", "utf8"),
  );
  assert.deepEqual(await snapshot(), before);
  const { rows } = await db.query(
    "select message_version from proposal_email_requests where request_id=$1",
    [email],
  );
  assert.deepEqual(
    rows,
    baseline === "complete" ? [{ message_version: 1 }] : [],
  );
  const {
    rows: [bucket],
  } = await db.query<{ public: boolean }>(
    "select public from storage.buckets where id='pitch-videos'",
  );
  assert.equal(bucket.public, false);
  const {
    rows: [policy],
  } =
    await db.query(`select bool_and(rowsecurity) as protected,count(*)::int as total from pg_tables where schemaname='public'
    and tablename in ('radar_workspace_items','prospect_contacts','competitor_reports','proposal_responses','pitch_batch_items','pitch_clips','proposal_email_requests','proposal_telegram_delivery')`);
  assert.deepEqual(policy, { protected: true, total: 8 });
  const rights = await db.query(`select
    has_table_privilege('anon','public.proposal_email_requests','select') as anon_read,
    has_table_privilege('authenticated','public.proposal_email_requests','insert') as member_insert,
    has_column_privilege('service_role','public.proposal_email_requests','accepted_at','update') as worker_accept,
    has_column_privilege('service_role','public.proposal_email_requests','fingerprint','update') as worker_rewrite`);
  assert.deepEqual(rights.rows, [
    {
      anon_read: false,
      member_insert: false,
      worker_accept: true,
      worker_rewrite: false,
    },
  ]);
  await db.exec("set role service_role");
  const nextId = randomUUID(),
    nextFingerprint = createHash("sha256").update(nextId).digest("hex");
  await createRequest(nextId, nextFingerprint);
  assert.deepEqual(
    (
      await db.query(
        "select message_version from proposal_email_requests where request_id=$1",
        [nextId],
      )
    ).rows,
    [{ message_version: 2 }],
  );
  await assert.rejects(createRequest(randomUUID(), nextFingerprint), {
    code: "23505",
  });
  const telegram = await db.query(
    "select proposal_telegram_step($1,$2,$3,'status')->>'status' as state",
    [wid, proposal, digest],
  );
  assert.deepEqual(telegram.rows, [
    { state: baseline === "discover-only" ? "unlinked" : "pending" },
  ]);
}

for (const baseline of [
  "discover-only",
  "missing-email",
  "complete",
] as const) {
  test(`SQL Editor acquisition upgrade preserves paid workspaces and repairs proposal delivery from ${baseline}`, (t) =>
    verifyUpgrade(t, baseline));
}

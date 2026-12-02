import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { manualAdPage } from "../lib/agency/ad-review";

test("imported landing copy reports its source and leaves unmeasured signals unknown", () => {
  const review = manualAdPage.compare(
    {
      copy: "Roof inspections",
      landingUrl: "https://site.example/offer",
      landingText: "Book roof inspections today",
    },
    null,
  );
  assert.equal(review.basis, "User-supplied landing page text");
  assert.match(review.summary, /2 of 2/);
  assert.equal(
    review.signals.find((s) => s.label === "Mobile performance")?.value,
    "Unknown",
  );
});

test("batch research, selection and package retries isolate tenants and charge a reused audit once", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
 create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  for (const f of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
  const one = async (q: string, params: unknown[] = []) =>
    (await db.query<Record<string, unknown>>(q, params)).rows[0];
  const owner = randomUUID(),
    other = randomUUID();
  await db.query(
    "insert into auth.users values($1,'one@example.test'),($2,'two@example.test')",
    [owner, other],
  );
  const wid = (
      await one("select id from workspaces where owner_id=$1", [owner])
    ).id,
    foreign = (
      await one("select id from workspaces where owner_id=$1", [other])
    ).id;
  const p = (
      await one("select add_prospect($1,$2) as id", [
        wid,
        JSON.stringify({ name: "Fixture", url: "https://example.test" }),
      ])
    ).id,
    b = randomUUID();
  await assert.rejects(
    db.query("select start_pitch_batch($1,$2,$3)", [wid, b, [p]]),
    /agency access/,
  );
  await db.query(
    "update subscriptions set status='active',plan_id='agency',expires_at=now()+interval '1 month' where workspace_id in ($1,$2)",
    [wid, foreign],
  );
  await assert.rejects(
    db.query("select start_pitch_batch($1,$2,$3)", [foreign, b, [p]]),
    /not found/,
  );
  const start = () =>
    db.query("select start_pitch_batch($1,$2,$3)", [wid, b, [p]]);
  await start();
  await start();
  const item = await one("select * from pitch_batch_items where batch_id=$1", [
    b,
  ]);
  const update = (op: string, budget = 0) =>
    one("select update_pitch_batch($1,$2,$3,$4,$5) as changed", [
      wid,
      b,
      op,
      [item.id],
      budget,
    ]);
  assert.equal(item.audit_id, null);
  assert.equal(item.screen_status, "queued");
  assert.equal(
    (
      await one(
        "select count(*)::int as n from website_audits where workspace_id=$1",
        [wid],
      )
    ).n,
    0,
  );
  assert.equal(
    (
      await one(
        "select count(*)::int as n from credit_transactions where workspace_id=$1 and amount=-1",
        [wid],
      )
    ).n,
    0,
  );
  await assert.rejects(update("generate", 1), /completed preliminary screen/);
  const screening = (await one("select claim_pitch_screen() as job")).job as {
    id: string;
    url: string;
    screen_lease: string;
  };
  assert.equal(screening.id, item.id);
  assert.equal(screening.url, "https://example.test");
  const screenResult = JSON.stringify({
    source: "homepage",
    url: screening.url,
    findings: ["No booking link"],
    observedAt: new Date().toISOString(),
    summary: "No booking link observed",
  });
  const screen = (ticket: string) =>
    one("select finish_pitch_screen($1,$2,70,$3,null) as ok", [
      item.id,
      ticket,
      screenResult,
    ]);
  assert.equal((await screen(randomUUID())).ok, false);
  assert.equal((await screen(screening.screen_lease)).ok, true);
  assert.equal((await screen(screening.screen_lease)).ok, false);
  await assert.rejects(update("generate", 0), /Approved audit credit/);
  assert.equal(
    (
      await one(
        "select count(*)::int as n from website_audits where workspace_id=$1",
        [wid],
      )
    ).n,
    0,
  );
  assert.equal((await update("generate", 1)).changed, 1);
  assert.equal((await update("generate", 1)).changed, 0);
  item.audit_id = (
    await one("select audit_id from pitch_batch_items where id=$1", [item.id])
  ).audit_id;
  assert.ok(item.audit_id);
  assert.equal((await one("select claim_pitch_package() as job")).job, null);
  assert.equal(
    (
      await one(
        "select count(*)::int as n from credit_transactions where reference=$1 and amount=-1",
        [item.audit_id],
      )
    ).n,
    1,
  );
  await db.query(
    "update website_audits set status='completed',result='{}'::jsonb where id=$1",
    [item.audit_id],
  );
  assert.equal((await update("generate")).changed, 0);
  const job = (await one("select claim_pitch_package() as job")).job as {
    lease: string;
  };
  assert.equal((await one("select claim_pitch_package() as job")).job, null);
  await db.query(
    "update pitch_batch_items set lease_until=now()-interval '1 second' where id=$1",
    [item.id],
  );
  const retry = (await one("select claim_pitch_package() as job")).job as {
    lease: string;
  };
  const finish = async (ticket: string) =>
    (
      await one("select finish_pitch_package($1,$2,$3,$4,$5,$6,null) as ok", [
        item.id,
        ticket,
        JSON.stringify({ headline: "Concept" }),
        JSON.stringify({ title: "Draft", currency: "USD" }),
        "[]",
        "Draft email",
      ])
    ).ok;
  assert.equal(await finish(job.lease), false);
  assert.equal(await finish(retry.lease), true);
  assert.equal(await finish(retry.lease), false);
  assert.equal(
    (
      await one(
        "select count(*)::int as n from proposals where workspace_id=$1",
        [wid],
      )
    ).n,
    1,
  );
  const next = randomUUID();
  await db.query("select start_pitch_batch($1,$2,$3)", [wid, next, [p]]);
  const cached = await one(
    "select * from pitch_batch_items where batch_id=$1",
    [next],
  );
  assert.equal(cached.audit_id, item.audit_id);
  assert.equal(cached.screen_status, "done");
  assert.equal((await one("select claim_pitch_screen() as job")).job, null);
  await db.query("select update_pitch_batch($1,$2,'cancel','{}')", [wid, next]);
  assert.equal(
    (
      await one("select status from pitch_batch_items where batch_id=$1", [
        next,
      ])
    ).status,
    "cancelled",
  );
  assert.equal(
    (
      await one(
        "select has_function_privilege('anon','public.claim_pitch_package()','execute') as allowed",
      )
    ).allowed,
    false,
  );
  const more: string[] = [];
  for (let i = 0; i < 3; i++) {
    const row = await one("select add_prospect($1,$2) as id", [
      wid,
      JSON.stringify({
        name: "Test " + i,
        url: "https://batch-" + i + ".example",
      }),
    ]);
    more.push(String(row.id));
  }
  const capped = randomUUID();
  await db.query("select start_pitch_batch($1,$2,$3)", [wid, capped, more]);
  const first = (await one("select claim_pitch_screen() as job")).job as {
    id: string;
    screen_lease: string;
  };
  const second = (await one("select claim_pitch_screen() as job")).job as {
    id: string;
    screen_lease: string;
  };
  assert.notEqual(first.id, second.id);
  assert.equal((await one("select claim_pitch_screen() as job")).job, null);
  await update("enrich");
  assert.equal((await one("select claim_batch_enrichment() as job")).job, null);
  await db.query(
    "update pitch_batch_items set screen_until=now()-interval '1 second' where id=$1",
    [first.id],
  );
  assert.equal(
    (
      await one("select finish_pitch_screen($1,$2,42,$3,null) as ok", [
        first.id,
        first.screen_lease,
        screenResult,
      ])
    ).ok,
    false,
  );
  await db.query(
    "update agency_resource_limits set monthly_prechecks=1 where plan_id='agency'",
  );
  assert.equal((await one("select claim_pitch_screen() as job")).job, null);
  assert.ok(
    Number(
      (
        await one(
          "select count(*) as n from pitch_batch_items where batch_id=$1 and error='Monthly preliminary check limit reached'",
          [capped],
        )
      ).n,
    ) >= 1,
  );
  assert.equal(
    (
      await one(
        "select count(*)::int as n from website_audits where workspace_id=$1",
        [wid],
      )
    ).n,
    1,
  );
  await db.query("select update_pitch_batch($1,$2,'cancel','{}')", [
    wid,
    capped,
  ]);
  assert.equal(
    (
      await one("select finish_pitch_screen($1,$2,42,$3,null) as ok", [
        second.id,
        second.screen_lease,
        screenResult,
      ])
    ).ok,
    false,
  );
  await db.query(
    "update agency_resource_limits set monthly_prechecks=250 where plan_id='agency'",
  );
  const retryBatch = randomUUID();
  await db.query("select start_pitch_batch($1,$2,$3)", [
    wid,
    retryBatch,
    [more[0]],
  ]);
  const screened = (await one("select claim_pitch_screen() as job")).job as {
    id: string;
    screen_lease: string;
  };
  await db.query("select finish_pitch_screen($1,$2,null,$3,null)", [
    screened.id,
    screened.screen_lease,
    JSON.stringify({
      source: "unknown",
      findings: [],
      summary: "Website did not provide readable HTML.",
    }),
  ]);
  const starting = (
    await one(
      "select allowance+extra as n from credit_balances where workspace_id=$1",
      [wid],
    )
  ).n;
  const retryOp = (op: string, budget: number) =>
    one("select update_pitch_batch($1,$2,$3,$4,$5) as n", [
      wid,
      retryBatch,
      op,
      [screened.id],
      budget,
    ]);
  assert.equal((await retryOp("generate", 1)).n, 1);
  // The first test audit was completed using an inline fixture. Only the selected new audit needs the actual queue.
  await db.query(
    "update background_jobs set status='completed' where audit_id=$1",
    [item.audit_id],
  );
  for (let i = 0; i < 3; i++) {
    const running = (await one("select claim_audit() as j")).j as {
      id: string;
      lease: string;
    };
    assert.equal(
      (
        await one("select fail_audit($1,$2,'Test worker failure') as ok", [
          running.id,
          running.lease,
        ])
      ).ok,
      true,
    );
    await db.query(
      "update background_jobs set available_at=now() where id=$1",
      [running.id],
    );
  }
  assert.equal(
    (
      await one(
        "select allowance+extra as n from credit_balances where workspace_id=$1",
        [wid],
      )
    ).n,
    starting,
  );
  assert.equal((await one("select claim_pitch_package() as job")).job, null);
  assert.equal(
    (
      await one("select status from pitch_batch_items where id=$1", [
        screened.id,
      ])
    ).status,
    "failed",
  );
  await assert.rejects(retryOp("retry", 0), /Approved audit credit/);
  assert.equal((await retryOp("retry", 1)).n, 1);
  assert.equal((await retryOp("retry", 1)).n, 0);
  // Render reservations are independent of audit credits and an owner cannot reserve a different tenant's audit.
  await t.test(
    "video reservations reconcile uploads once and clean up only expired, abandoned or replaced files",
    async () => {
      await db.query(
        "update website_audits set screenshot_path='fixture.jpg' where id=$1",
        [item.audit_id],
      );
      await assert.rejects(
        db.query("select reserve_pitch_video($1,$2,'v1',false)", [
          foreign,
          item.audit_id,
        ]),
        /screenshot/,
      );
      const reserve = async (force = false) =>
        (
          await one("select reserve_pitch_video($1,$2,'v1', $3) as r", [
            wid,
            item.audit_id,
            force,
          ])
        ).r as { ticket?: string; cached: boolean; expiresAt?: string };
      const clip = await reserve();
      assert.ok(clip.ticket);
      assert.ok(Date.parse(clip.expiresAt!) > Date.now());
      const begin = async (
        ticket: string,
        digest = "a".repeat(64),
        workspace = wid,
      ) =>
        (
          await one("select begin_pitch_upload($1,$2,$3,$4,100) as state", [
            workspace,
            item.audit_id,
            ticket,
            digest,
          ])
        ).state;
      const finishClip = async (ticket: string) =>
        (
          (
            await one("select finish_pitch_video($1,$2,$3) as r", [
              wid,
              item.audit_id,
              ticket,
            ])
          ).r as { saved: boolean }
        ).saved;
      const due = (ticket: string) =>
        db.query(
          "update pitch_clip_files set cleanup_at=now()-interval '1 second' where ticket=$1",
          [ticket],
        );
      const claim = async () =>
        (
          await db.query<{ vid: string; wid: string; lease: string }>(
            "select * from claim_pitch_video_cleanup(8)",
          )
        ).rows;
      const ack = async (
        video: string,
        lease: string,
        success: boolean,
        workspace = wid,
      ) =>
        (
          await one("select complete_pitch_video_cleanup($1,$2,$3,$4) as ok", [
            workspace,
            video,
            lease,
            success,
          ])
        ).ok;
      await due(clip.ticket);
      assert.deepEqual(await claim(), []); // A valid pending ticket is protected even if its queue date is stale.
      assert.equal(await begin(clip.ticket, undefined, foreign), "expired");
      assert.equal(await begin(clip.ticket), "upload");
      assert.equal(await begin(clip.ticket), "upload");
      assert.equal(await begin(clip.ticket, "b".repeat(64)), "different");
      await assert.rejects(reserve(), /progress/);
      assert.equal(await finishClip(randomUUID()), false);
      assert.equal(await finishClip(clip.ticket), true);
      assert.equal((await reserve()).cached, true);
      assert.equal(await finishClip(clip.ticket), true); // A lost confirmation can be replayed.
      assert.equal(await begin(clip.ticket), "saved");
      assert.equal(
        (
          await one(
            "select attempts from pitch_clip_usage where workspace_id=$1",
            [wid],
          )
        ).attempts,
        1,
      );
      await due(clip.ticket);
      assert.deepEqual(await claim(), []); // A finalized file is protected too.
      const newer = (await reserve(true)).ticket!;
      assert.equal(await begin(newer), "upload");
      assert.equal(await finishClip(newer), true);
      assert.deepEqual(await claim(), []); // Signed URLs for the previous asset get a grace period.
      await due(clip.ticket);
      const [cleanupJob] = await claim();
      assert.equal(cleanupJob.vid, clip.ticket);
      assert.deepEqual(await claim(), []);
      assert.equal(
        await ack(cleanupJob.vid, cleanupJob.lease, true, foreign),
        false,
      );
      assert.equal(await ack(cleanupJob.vid, randomUUID(), true), false);
      assert.equal(await ack(cleanupJob.vid, cleanupJob.lease, false), true);
      assert.deepEqual(await claim(), []);
      await due(cleanupJob.vid);
      const [retryRemoval] = await claim();
      assert.notEqual(retryRemoval.lease, cleanupJob.lease);
      assert.equal(await ack(cleanupJob.vid, retryRemoval.lease, true), true);
      assert.equal(await finishClip(cleanupJob.vid), true);
      assert.equal(
        (
          await one("select asset from pitch_clips where audit_id=$1", [
            item.audit_id,
          ])
        ).asset,
        wid + "/" + newer + ".webm",
      );
      const expired = (await reserve(true)).ticket!;
      assert.equal(await begin(expired), "upload");
      await db.query(
        "update pitch_clips set expires_at=now()-interval '1 second' where ticket=$1",
        [expired],
      );
      assert.equal(await begin(expired), "expired");
      assert.equal(await finishClip(expired), false);
      await due(expired);
      const [expiredJob] = await claim();
      assert.equal(expiredJob.vid, expired);
      assert.equal(await ack(expired, expiredJob.lease, true), true);
      const abandoned = (await reserve(true)).ticket!;
      await db.query("select abandon_pitch_video($1,$2,$3)", [
        wid,
        item.audit_id,
        abandoned,
      ]);
      assert.equal(await begin(abandoned), "expired");
      await due(abandoned);
      const [abandonedJob] = await claim();
      assert.equal(abandonedJob.vid, abandoned);
      assert.equal(await ack(abandoned, abandonedJob.lease, true), true);
      await db.query(
        "update pitch_clip_files set removed_at=now()-interval '31 days' where ticket=$1",
        [abandoned],
      );
      await claim();
      assert.equal(
        (
          await one(
            "select count(*)::int as n from pitch_clip_files where ticket=$1",
            [abandoned],
          )
        ).n,
        0,
      );
      assert.equal(await finishClip(expired), false); // An exceptionally late Storage result requeues this ticket.
      await due(expired);
      assert.equal((await claim())[0].vid, expired);
      assert.equal(
        (
          await one(
            "select has_function_privilege('authenticated','public.claim_pitch_video_cleanup(integer)','execute') as ok",
          )
        ).ok,
        false,
      );
      await db.query(
        "update agency_resource_limits set monthly_videos=1 where plan_id='agency'",
      );
      await assert.rejects(reserve(true), /render limit/);
      await db.query("delete from pitch_clips where audit_id=$1", [
        item.audit_id,
      ]);
      assert.ok(
        (
          await one(
            "select cleanup_at is not null as queued from pitch_clip_files where ticket=$1",
            [newer],
          )
        ).queued,
      );
      await due(newer);
      assert.equal((await claim())[0].vid, newer); // Cascading audit/workspace deletion keeps the cleanup receipt.
      assert.equal(
        (
          await one(
            "select count(*)::int as n from credit_transactions where reference=$1 and amount=-1",
            [item.audit_id],
          )
        ).n,
        1,
      );
    },
  );
});

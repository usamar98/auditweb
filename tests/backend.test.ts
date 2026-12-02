import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import Stripe from "stripe";
import { verifyWebhook } from "../lib/server/billing";
import { hashToken, newToken, sameOrigin, urlField } from "../lib/server/http";
import { GET as authCallback } from "../app/auth/callback/route";
import { getActiveOffer, LIFETIME_ENDS_AT_MS } from "../lib/pricing";

test("an invalid authentication callback cannot open an external redirect", async () => {
  const response = await authCallback(
    new Request(
      "https://pitch.example/auth/callback?next=https://outside.example",
    ),
  );
  assert.equal(response.status, 307);
  assert.equal(
    response.headers.get("location"),
    "https://pitch.example/login?error=verification",
  );
});

test("Stripe signatures verify against the original body and reject modifications", () => {
  const stripe = new Stripe("sk_test_placeholder"),
    payload = JSON.stringify({ id: "evt_test", type: "invoice.paid" }),
    secret = "whsec_localtest";
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  assert.equal(
    verifyWebhook(stripe, payload, signature, secret).id,
    "evt_test",
  );
  assert.throws(() => verifyWebhook(stripe, payload + " ", signature, secret));
});
test("share tokens, URL input, origin checks", () => {
  const a = newToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, newToken());
  assert.equal(hashToken(a).length, 64);
  assert.equal(urlField.parse("example.com"), "https://example.com/");
  assert.throws(() => urlField.parse("file:///etc/hosts"));
  assert.throws(() =>
    sameOrigin(
      new Request("https://pitch.test/api", {
        headers: { origin: "https://other.test" },
      }),
    ),
  );
});
test("database workspace provisioning, policies, queue, publishing and payments", async (t) => {
  const db = new PGlite(),
    uid = randomUUID(),
    other = randomUUID();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,service_role;
 create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    for (const name of readdirSync("supabase/migrations")
      .filter((n) => n.endsWith(".sql"))
      .sort())
      await db.exec(readFileSync("supabase/migrations/" + name, "utf8"));
    const field = async <T = string>(q: string, params: unknown[] = []) =>
      Object.values((await db.query<Record<string, T>>(q, params)).rows[0])[0];
    await db.query(
      "insert into auth.users values ($1,'one@example.test'),($2,'two@example.test')",
      [uid, other],
    );
    const wid = await field("select id from workspaces where owner_id=$1", [
        uid,
      ]),
      otherWid = await field("select id from workspaces where owner_id=$1", [
        other,
      ]);
    const add = async (w: string, u: string) =>
      field("select add_prospect($1,$2)", [
        w,
        JSON.stringify({ name: "Test business", url: u }),
      ]);
    const pid = await add(wid, "https://example.test"),
      foreign = await add(otherWid, "https://two.test");
    await t.test(
      "RLS confines owned records and denies direct entitlement changes",
      async () => {
        await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
          uid,
        ]);
        await db.exec("set role authenticated");
        assert.equal(
          await field<number>("select count(*)::int from prospects"),
          1,
        );
        assert.equal(
          await field<number>(
            "select count(*)::int from workspaces where id=$1",
            [otherWid],
          ),
          0,
        );
        await assert.rejects(
          db.query(
            "update credit_balances set extra=100 where workspace_id=$1",
            [wid],
          ),
          /permission denied/,
        );
        await assert.rejects(
          db.query("select queue_audit($1,$2)", [otherWid, foreign]),
          /permission denied/,
        );
        await db.exec("reset role");
      },
    );
    type Job = { id: string; jobId: string };
    type Lease = { id: string; lease: string };
    const queue = (w: string, p: string) =>
      field<Job>("select queue_audit($1,$2)", [w, p]);
    await assert.rejects(queue(wid, foreign), /no rows/);
    const job = await queue(wid, pid);
    await t.test(
      "repeat requests share a job and deduct one credit",
      async () => {
        assert.deepEqual(await queue(wid, pid), job);
        assert.equal(
          await field<number>(
            "select allowance from credit_balances where workspace_id=$1",
            [wid],
          ),
          0,
        );
        await assert.rejects(
          queue(wid, await add(wid, "https://three.test")),
          /credits remain/,
        );
      },
    );
    await t.test(
      "attempt limits release the reservation and stale writes fail",
      async () => {
        for (let i = 0; i < 3; i++) {
          const lease = await field<Lease>("select claim_audit()");
          assert.equal(lease.id, job.jobId);
          assert.equal(
            await field<boolean>("select fail_audit($1,$2,'failure')", [
              lease.id,
              randomUUID(),
            ]),
            false,
          );
          assert.equal(
            await field<boolean>("select fail_audit($1,$2,'failure')", [
              lease.id,
              lease.lease,
            ]),
            true,
          );
          await db.exec("update background_jobs set available_at=now()");
        }
        assert.equal(
          await field<number>(
            "select allowance from credit_balances where workspace_id=$1",
            [wid],
          ),
          1,
        );
      },
    );
    const job2 = await queue(wid, pid),
      lease = await field<Lease>("select claim_audit()");
    const result = {
      raw: { title: "Example" },
      usage: [],
      findings: [
        {
          id: "title",
          category: "SEO",
          title: "Page title",
          severity: "low",
          evidence: "Observed title",
        },
      ],
      technologies: [],
      advertising: {
        status: "Unknown",
        confidence: "low",
        observedAt: new Date().toISOString(),
      },
      score: {
        total: 50,
        version: "v1",
        factors: [
          {
            name: "Commercial intent",
            points: 0,
            max: 20,
            reason: "No evidence",
          },
        ],
      },
    };
    await t.test(
      "completion persists findings and correct prospect score",
      async () => {
        assert.equal(
          await field<boolean>("select complete_audit($1,$2,$3)", [
            lease.id,
            lease.lease,
            JSON.stringify(result),
          ]),
          true,
        );
        assert.equal(
          await field<boolean>("select complete_audit($1,$2,$3)", [
            lease.id,
            lease.lease,
            JSON.stringify(result),
          ]),
          false,
        );
        assert.equal(
          await field<number>("select score from prospects where id=$1", [pid]),
          50,
        );
        assert.equal(
          await field("select title from audit_findings where audit_id=$1", [
            job2.id,
          ]),
          "Page title",
        );
      },
    );
    await t.test(
      "only a dated, manually confirmed observation changes advertising priority",
      async () => {
        const evidence = (confirmed: boolean) =>
          db.query("select record_ad_evidence($1,$2,$3,$4,$5)", [
            wid,
            pid,
            "https://example.com/public-ad",
            "Reviewed public creative",
            confirmed,
          ]);
        await evidence(false);
        assert.equal(
          await field<number>(
            "select total from opportunity_scores where audit_id=$1",
            [job2.id],
          ),
          50,
        );
        await evidence(true);
        assert.equal(
          await field<number>(
            "select total from opportunity_scores where audit_id=$1",
            [job2.id],
          ),
          70,
        );
        assert.equal(
          await field(
            "select status from advertisement_signals where audit_id=$1",
            [job2.id],
          ),
          "Confirmed advertising activity",
        );
      },
    );
    await t.test(
      "redesign, draft, publication, rotation and revocation",
      async () => {
        const rid = await field("select save_redesign($1,$2,$3)", [
          wid,
          job2.id,
          JSON.stringify({ headline: "Concept" }),
        ]);
        const doc = { audit_id: job2.id, redesign_id: rid, title: "Proposal" },
          parts = [
            {
              key: "summary",
              title: "Summary",
              body: "Observed evidence",
              enabled: true,
            },
          ];
        const prop = await field("select save_proposal($1,$2,$3)", [
          wid,
          JSON.stringify(doc),
          JSON.stringify(parts),
        ]);
        await assert.rejects(
          db.query("select share_proposal($1,$2,'bad')", [otherWid, prop]),
          /not found/,
        );
        assert.equal(
          await field<number>(
            "select count(*)::int from proposal_share_links where proposal_id=$1",
            [prop],
          ),
          0,
        );
        const h = hashToken(newToken());
        await db.query("select share_proposal($1,$2,$3)", [wid, prop, h]);
        assert.equal(
          await field(
            "select token_hash from proposal_share_links where proposal_id=$1 and revoked_at is null",
            [prop],
          ),
          h,
        );
        assert.equal(await field("select owner_token_ciphertext from proposal_share_links where proposal_id=$1", [prop]), null);
        assert.equal(await field("select has_function_privilege('authenticated','public.set_proposal_delivery_link(uuid,uuid,text,text)','EXECUTE')"), false);
        assert.equal(await field("select has_table_privilege('anon','public.proposal_share_links','SELECT')"), false);
        await assert.rejects(db.query("select set_proposal_delivery_link($1,$2,$3,$4)", [otherWid, prop, h, "other"]), /not found/);
        const rotated = hashToken(newToken());
        await db.query("select set_proposal_delivery_link($1,$2,$3,$4)", [wid, prop, rotated, "ciphertext"]);
        assert.deepEqual((await db.query("select token_hash, owner_token_ciphertext from proposal_share_links where proposal_id=$1 and revoked_at is null", [prop])).rows,
          [{ token_hash: rotated, owner_token_ciphertext: "ciphertext" }]);
        await db.query("select set_proposal_delivery_link($1,$2,null,null)", [wid, prop]);
        assert.equal(await field("select owner_token_ciphertext from proposal_share_links where proposal_id=$1", [prop]), null);
        assert.equal(
          await field("select status from proposals where id=$1", [prop]),
          "draft",
        );
      },
    );
    await t.test(
      "payment replay and alternative event IDs cannot double grant; refunds reverse proportionally",
      async () => {
        const pay = (id: string, doc: object) =>
          field<boolean>("select process_payment($1,'test',1,$2,$3)", [
            id,
            wid,
            JSON.stringify(doc),
          ]);
        const doc = {
          payment: "pi_test",
          amount: 4900,
          currency: "usd",
          kind: "credits",
          credits: 5,
        };
        assert.equal(await pay("evt1", doc), true);
        assert.equal(await pay("evt1", doc), false);
        await pay("evt2", doc);
        assert.equal(
          await field<number>(
            "select extra from credit_balances where workspace_id=$1",
            [wid],
          ),
          5,
        );
        await pay("evt3", { refund: "pi_test", amount: 980 });
        await pay("evt4", { refund: "pi_test", amount: 980 });
        assert.equal(
          await field<number>(
            "select extra from credit_balances where workspace_id=$1",
            [wid],
          ),
          4,
        );
        await pay("evt5", {
          subscription_id: "sub_test",
          plan_id: "professional",
          status: "active",
          expires: Math.floor(Date.now() / 1000) + 86400,
        });
        assert.equal(
          await field<number>("select (sync_credits($1)).allowance", [wid]),
          20,
        );
        await pay("evt6", {
          subscription_id: "sub_test",
          plan_id: "professional",
          status: "canceled",
          expires: 0,
        });
        assert.equal(await field("select (active_plan($1)).id", [wid]), "free");
      },
    );
    await t.test(
      "simultaneous checkouts share a reservation and abandoned previous offers release immediately",
      async () => {
        const reserve = (price: string) =>
          field<{ nonce: string; price: string }>(
            "select reserve_offer_checkout($1,$2,$3)",
            [wid, getActiveOffer().id, price],
          );
        const [first, second] = await Promise.all([
          reserve("price_active"),
          reserve("price_active"),
        ]);
        assert.equal(second.nonce, first.nonce);
        assert.equal(second.price, first.price);
        await db.query(
          "update subscriptions set checkout_offer=$1,checkout_price='obsolete',checkout_session=null where workspace_id=$2",
          [getActiveOffer().id === "monthly" ? "lifetime" : "monthly", wid],
        );
        const current = await reserve("price_active");
        assert.notEqual(current.nonce, first.nonce);
        assert.equal(current.price, "price_active");
      },
    );
    await t.test(
      "Lifetime persists independently, refreshes monthly, and revokes only on a full refund",
      async () => {
        const cutoff = LIFETIME_ENDS_AT_MS / 1000;
        await db.exec("set role service_role");
        assert.equal(
          await field("select private.offer_at(to_timestamp($1))", [
            cutoff - 0.001,
          ]),
          "lifetime",
        );
        assert.equal(
          await field("select private.offer_at(to_timestamp($1))", [cutoff]),
          "monthly",
        );
        await assert.rejects(
          db.query("select reserve_subscription_checkout($1,'obsolete')", [
            wid,
          ]),
          /permission denied/,
        );
        await db.exec("reset role");
        const grant = (eid: string, payment: string, at = cutoff - 1) =>
          field("select fulfill_lifetime($1,$2,$3,$4,0)", [
            wid,
            eid,
            payment,
            at,
          ]);
        const plan = () => field("select (active_plan($1)).id", [wid]);
        const balance = () =>
          field<number>("select (sync_credits($1)).allowance", [wid]);
        await assert.rejects(
          db.query("select reserve_offer_checkout($1,$2,'price_invalid')", [
            wid,
            getActiveOffer().id === "monthly" ? "lifetime" : "monthly",
          ]),
          /no longer available/,
        );
        assert.equal(await grant("late", "pi_late", cutoff), "rejected");
        assert.equal(await plan(), "free");
        assert.equal(await grant("timely", "pi_life"), "granted");
        assert.equal(await plan(), "agency");
        assert.equal(await balance(), 60);
        await db.query(
          "update credit_balances set allowance=42 where workspace_id=$1",
          [wid],
        );
        assert.equal(await grant("timely", "pi_life"), "granted");
        assert.equal(await balance(), 42);
        assert.equal(await grant("alternative_event", "pi_life"), "granted");
        assert.equal(await grant("duplicate_sale", "pi_another"), "rejected");
        await assert.rejects(
          db.query("select reserve_offer_checkout($1,$2,'price')", [
            wid,
            getActiveOffer().id,
          ]),
          /Lifetime access/,
        );
        await db.query(
          "update credit_balances set period='2000-01' where workspace_id=$1",
          [wid],
        );
        assert.equal(await balance(), 60);
        await db.query(
          "select process_payment('partial','charge.refunded',15,$1,$2)",
          [wid, JSON.stringify({ refund: "pi_life", amount: 1500 })],
        );
        assert.equal(await plan(), "agency");
        await db.query(
          "select process_payment('full','charge.refunded',17,$1,$2)",
          [wid, JSON.stringify({ refund: "pi_life", amount: 19900 })],
        );
        assert.equal(await plan(), "free");
        assert.equal(await balance(), 0);
        assert.equal(await grant("redelivery", "pi_life"), "refunded");
        assert.equal(
          await field<number>(
            "select extra from credit_balances where workspace_id=$1",
            [wid],
          ),
          4,
        );
      },
    );
    await t.test(
      "a legacy subscriber can purchase Lifetime while preserving usage and prior prepaid access on refund",
      async () => {
        const pay = (eid: string, doc: object) =>
          field("select process_payment($1,'test',25,$2,$3)", [
            eid,
            otherWid,
            JSON.stringify(doc),
          ]);
        const contract = {
          subscription_id: "sub_legacy",
          plan_id: "professional",
          status: "active",
          expires: Math.floor(Date.now() / 1000) + 86400,
        };
        await pay("legacy_active", contract);
        await db.query(
          "update credit_balances set allowance=8 where workspace_id=$1",
          [otherWid],
        );
        const grant = () =>
          field(
            "select fulfill_lifetime($1,'legacy_conversion','pi_conversion',$2,0)",
            [otherWid, LIFETIME_ENDS_AT_MS / 1000 - 1],
          );
        await grant();
        assert.equal(
          await field("select (active_plan($1)).id", [otherWid]),
          "agency",
        );
        assert.equal(
          await field<number>("select (sync_credits($1)).allowance", [
            otherWid,
          ]),
          48,
        );
        await pay("legacy_updated", { ...contract, plan_id: "agency" });
        await pay("legacy_updated_again", contract);
        assert.equal(
          await field<number>("select (sync_credits($1)).allowance", [
            otherWid,
          ]),
          48,
        );
        await pay("legacy_refund", { refund: "pi_conversion", amount: 19900 });
        assert.equal(
          await field("select (active_plan($1)).id", [otherWid]),
          "professional",
        );
        assert.equal(
          await field<number>("select (sync_credits($1)).allowance", [
            otherWid,
          ]),
          8,
        );
        assert.equal(await grant(), "refunded");
      },
    );
    await t.test("atomic window caps requests", async () => {
      assert.equal(
        await field<boolean>("select limit_request('test',1,60)"),
        true,
      );
      assert.equal(
        await field<boolean>("select limit_request('test',1,60)"),
        false,
      );
    });
  } finally {
    await db.close();
  }
});

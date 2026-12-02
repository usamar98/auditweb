import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { newToken } from "../lib/server/http";
import {
  proposalEmailInput,
  sendProposalEmail,
} from "../lib/server/proposal-email";

test("proposal email accepts one address and requires explicit consent", () => {
  const form = {
    proposalId: randomUUID(),
    shareToken: newToken(),
    requestId: randomUUID(),
    email: " Owner@Example.com ",
    consent: true,
  };
  assert.equal(proposalEmailInput.parse(form).email, "owner@example.com");
  for (const change of [
    { consent: false },
    { consent: undefined },
    { email: "a@example.com,b@example.com" },
    { shareToken: "arbitrary-url" },
    { requestId: "a" },
  ])
    assert.equal(
      proposalEmailInput.safeParse({ ...form, ...change }).success,
      false,
    );
});

test("an opted-in proposal survives an ambiguous provider response and a fresh browser request without double sending", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const wid = randomUUID();
  const input = proposalEmailInput.parse({
    proposalId: randomUUID(),
    requestId: randomUUID(),
    shareToken: newToken(),
    email: "recipient@example.com",
    consent: true,
  });
  const published = {
    url: "https://sitetopitch.example/p/" + input.shareToken,
  };
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://database.example.com",
    SUPABASE_SERVICE_ROLE_KEY: "test-server-only",
    RESEND_API_KEY: "test-key",
    EMAIL_FROM: "SiteToPitch <proposals@example.com>",
  };
  const old = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.workspaces (id uuid primary key);
    create table public.proposals (id uuid primary key);
  `);
  await db.query("insert into public.workspaces values ($1)", [wid]);
  await db.query("insert into public.proposals values ($1)", [
    input.proposalId,
  ]);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261202150010_proposal_email.sql",
      "utf8",
    ),
  );
  await db.exec("alter table public.proposal_email_requests add column message_version smallint not null default 2; set role authenticated");
  await assert.rejects(
    db.query("select * from public.proposal_email_requests"),
    /permission denied/,
  );
  await db.exec("set role service_role");

  const providerKeys: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (arg: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(arg));
      const values = JSON.parse(String(init?.body || "null"));
      if (url.hostname === "api.resend.com") {
        assert.equal(url.pathname, "/emails");
        assert.deepEqual(values.to, [input.email]);
        assert.ok(values.text.includes(published.url));
        assert.ok(values.text.includes("/api/sales/unsubscribe/"));
        providerKeys.push(
          new Headers(init?.headers).get("Idempotency-Key") || "",
        );
        if (providerKeys.length === 1)
          throw new DOMException("Timed out", "TimeoutError");
        return Response.json({ id: "provider-message-id" });
      }
      assert.equal(url.hostname, "database.example.com");
      assert.equal(url.pathname, "/rest/v1/proposal_email_requests");
      if (init?.method === "POST") {
        assert.ok(!JSON.stringify(values).includes(input.email));
        assert.ok(!JSON.stringify(values).includes(input.shareToken));
        try {
          const result = await db.query(
            "insert into public.proposal_email_requests(workspace_id, proposal_id, request_id, fingerprint, consent_version) values ($1,$2,$3,$4,$5) returning *",
            [
              values.workspace_id,
              values.proposal_id,
              values.request_id,
              values.fingerprint,
              values.consent_version,
            ],
          );
          return Response.json(result.rows[0], { status: 201 });
        } catch (error) {
          if (
            !(error instanceof Error) ||
            !("code" in error) ||
            error.code !== "23505"
          )
            throw error;
          return Response.json(
            { code: "23505", message: "duplicate key" },
            { status: 409 },
          );
        }
      }
      assert.equal(url.searchParams.get("workspace_id"), "eq." + wid);
      const requestId = url.searchParams.get("request_id")?.slice(3);
      const fingerprint = url.searchParams.get("fingerprint")?.slice(3);
      if (init?.method === "PATCH") {
        const result = await db.query(
          "update public.proposal_email_requests set accepted_at = $1 where workspace_id = $2 and fingerprint = $3 returning accepted_at",
          [values.accepted_at, wid, fingerprint],
        );
        return Response.json(result.rows[0]);
      }
      const result = requestId
        ? await db.query(
            "select * from public.proposal_email_requests where workspace_id=$1 and request_id=$2",
            [wid, requestId],
          )
        : await db.query(
            "select * from public.proposal_email_requests where workspace_id=$1 and fingerprint=$2",
            [wid, fingerprint],
          );
      return Response.json(requestId ? result.rows : result.rows[0]);
    },
  );

  await assert.rejects(
    sendProposalEmail(wid, input, published),
    /acceptance is unconfirmed/,
  );
  assert.deepEqual(
    await sendProposalEmail(
      wid,
      { ...input, requestId: randomUUID() },
      published,
    ),
    { status: "accepted", previouslyAccepted: false },
  );
  assert.deepEqual(await sendProposalEmail(wid, input, published), {
    status: "accepted",
    previouslyAccepted: true,
  });
  const reopened = proposalEmailInput.parse({
    ...input,
    proposalId: input.proposalId.toUpperCase(),
    requestId: randomUUID().toUpperCase(),
  });
  assert.equal(reopened.requestId, reopened.requestId.toLowerCase());
  assert.deepEqual(await sendProposalEmail(wid, reopened, published), {
    status: "accepted",
    previouslyAccepted: true,
  });
  await assert.rejects(
    sendProposalEmail(
      wid,
      { ...input, email: "different@example.com" },
      published,
    ),
    /different delivery/,
  );
  assert.equal(providerKeys.length, 2);
  assert.match(providerKeys[0], /^proposal\/v1\/[a-f0-9]{64}$/);
  assert.equal(providerKeys[0], providerKeys[1]);
  await db.exec(
    "reset role; update public.proposal_email_requests set accepted_at=null, created_at=now() - interval '25 hours'; set role service_role",
  );
  await assert.rejects(
    sendProposalEmail(wid, { ...input, requestId: randomUUID() }, published),
    /Check Resend activity/,
  );
  assert.equal(providerKeys.length, 2);
});

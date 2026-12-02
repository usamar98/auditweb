import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { POST as telegramWebhook } from "../app/api/telegram/webhook/route";
import { hashToken, newToken } from "../lib/server/http";
import {
  sendTelegramProposal,
  telegramEvent,
  verifyTelegramSecret,
} from "../lib/server/proposal-telegram";

test("the webhook checks Telegram's secret, binds only a hashed invitation and acknowledges a connection once", async (t) => {
  const keys = {
    TELEGRAM_BOT_TOKEN: "21:TEST",
    TELEGRAM_BOT_USERNAME: "pitch_bot",
    TELEGRAM_WEBHOOK_SECRET: "sample_secret_".repeat(3),
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example.test",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
  };
  const previous = new Map(
    Object.keys(keys).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, keys);
  const invite = newToken(),
    requests: string[] = [];
  const message = {
    update_id: 81,
    message: {
      date: 1796220000,
      chat: { type: "private", id: 11 },
      from: { id: 11, is_bot: false, first_name: "Ada" },
      text: "/start " + invite,
    },
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      assert.match(String(url), /\/rpc\/connect_proposal_telegram$/);
      const requestBody = JSON.parse(String(init?.body));
      assert.equal(requestBody.invite_digest, hashToken(invite));
      assert.equal(requestBody.attendee, 11);
      assert.equal(requestBody.display_name, "Ada");
      requests.push(String(url));
      return Response.json(requests.length === 1);
    },
  );
  const post = (secret: string) =>
    telegramWebhook(
      new Request("https://pitch.test/api/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": secret,
        },
        body: JSON.stringify(message),
      }),
    );
  try {
    assert.equal((await post("incorrect")).status, 403);
    assert.equal(requests.length, 0);
    const accepted = await post(keys.TELEGRAM_WEBHOOK_SECRET);
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).method, "sendMessage");
    assert.equal(await (await post(keys.TELEGRAM_WEBHOOK_SECRET)).text(), "");
    assert.equal(requests.length, 2);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("only explicit private-chat commands and bot block updates can change the recipient", () => {
  const invite = newToken();
  const base = {
    date: 1796220000,
    chat: { type: "private", id: 11 },
    from: { id: 11, is_bot: false, first_name: "Client", username: "client" },
    text: "/start " + invite,
  };
  const event = (message: unknown) =>
    telegramEvent({ update_id: 85, message }, "pitch_bot", "21");
  assert.deepEqual(event(base), {
    action: "connect",
    chat: 11,
    date: base.date,
    eventId: 85,
    name: "Client @client",
    digest: hashToken(invite),
  });
  for (const ignored of [
    { ...base, chat: { type: "group", id: 11 } },
    { ...base, from: { ...base.from, id: 12 } },
    { ...base, forward_origin: {} },
    { ...base, text: "/start@other_bot " + invite },
    { ...base, text: "/start" },
    { ...base, from: { ...base.from, is_bot: true } },
  ])
    assert.equal(event(ignored), null);
  assert.equal(event({ ...base, text: "/stop" })?.action, "stop");
  const block = {
    date: base.date,
    chat: base.chat,
    new_chat_member: { status: "kicked", user: { id: 21, is_bot: true } },
  };
  assert.equal(
    telegramEvent({ update_id: 86, my_chat_member: block }, "pitch_bot", "21")
      ?.action,
    "stop",
  );
  assert.equal(
    telegramEvent({ update_id: 86, my_chat_member: block }, "pitch_bot", "22"),
    null,
  );
  assert.equal(verifyTelegramSecret(null, "secret"), false);
  assert.equal(verifyTelegramSecret("different", "secret"), false);
  assert.equal(verifyTelegramSecret("secret", "secret"), true);
});

test("Telegram sends through the Bot API and classifies confirmed, rejected and ambiguous outcomes", async () => {
  const proposal = {
    title: "Website proposal",
    url: "https://pitch.test/p/token",
    agencyName: "Agency",
  };
  const send = (fetcher: typeof fetch) =>
    sendTelegramProposal("123:TEST", "456", proposal, fetcher);
  assert.equal(
    await send(async (url, init) => {
      assert.equal(url, "https://api.telegram.org/bot123:TEST/sendMessage");
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.chat_id, "456");
      assert.equal(
        payload.text,
        "Agency\nWebsite proposal\nhttps://pitch.test/p/token",
      );
      return Response.json({ ok: true, result: { message_id: 123 } });
    }),
    "accepted",
  );
  for (const [code, description, outcome] of [
    [403, "Forbidden: bot was blocked by the user", "unlinked"],
    [400, "Bad Request: chat not found", "unlinked"],
    [429, "Too Many Requests", "failed"],
    [500, "Internal Server Error", "uncertain"],
  ] as const) {
    assert.equal(
      await send(async () =>
        Response.json(
          { ok: false, error_code: code, description },
          { status: code },
        ),
      ),
      outcome,
    );
  }
  assert.equal(
    await send(async () => Response.json({ ok: true, result: {} })),
    "uncertain",
  );
  assert.equal(
    await send(async () => {
      throw new Error("connection closed");
    }),
    "uncertain",
  );
});

test("Telegram opt-in and sending remain scoped to one live proposal and hold a single dispatch reservation", async () => {
  const db = new PGlite(),
    wid = randomUUID(),
    pid = randomUUID();
  const share = hashToken(newToken()),
    rotated = hashToken(newToken()),
    nonce = hashToken(newToken()),
    nextNonce = hashToken(newToken());
  const scalar = async <T>(sql: string, args: unknown[] = []) =>
    Object.values((await db.query<Record<string, T>>(sql, args)).rows[0])[0];
  type Step = {
    status: string;
    issued?: boolean;
    attempt?: string;
    chatId?: string;
    recipientName?: string;
  };
  const step = (
    action: string,
    digest = share,
    token: string | null = null,
    owner = wid,
  ) =>
    scalar<Step>("select proposal_telegram_step($1,$2,$3,$4,$5)", [
      owner,
      pid,
      digest,
      action,
      token,
    ]);
  const connect = (token: string) =>
    scalar<boolean>(
      "select connect_proposal_telegram($1,321,'Ada @ada','2026-12-01 10:00Z',55)",
      [token],
    );
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create table proposal_share_links(proposal_id uuid unique,workspace_id uuid,token_hash text unique,revoked_at timestamptz); grant all on proposal_share_links to service_role;",
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/20261202150020_proposal_telegram.sql",
        "utf8",
      ),
    );
    await db.query("insert into proposal_share_links values($1,$2,$3,null)", [
      pid,
      wid,
      share,
    ]);
    await db.exec("set role authenticated");
    await assert.rejects(step("status"), /permission denied/);
    await assert.rejects(
      db.query("select * from proposal_telegram_delivery"),
      /permission denied/,
    );
    await db.exec("reset role; set role service_role");
    assert.equal((await step("status")).status, "unlinked");
    await assert.rejects(
      step("invite", share, nonce, randomUUID()),
      /not found/,
    );
    assert.equal((await step("invite", share, nonce)).issued, true);
    assert.equal((await step("send")).status, "pending");
    await db.exec(
      "update proposal_telegram_delivery set expires_at=now() - interval '1 second'",
    );
    assert.equal(await connect(nonce), false);
    assert.equal((await step("status")).status, "unlinked");
    await step("invite", share, nonce);
    await step("invite", share, nextNonce);
    assert.equal(await connect(nonce), false);
    assert.equal(await connect(nextNonce), true);
    assert.equal(await connect(nextNonce), false);
    assert.deepEqual(await step("status"), {
      status: "linked",
      recipientName: "Ada @ada",
    });
    await db.exec(
      "select disconnect_proposal_telegram(321,'2026-12-01 09:59Z',2000)",
    );
    assert.equal((await step("status")).status, "linked");
    assert.equal((await step("invite", share, nonce)).issued, undefined);
    const reservations = await Promise.all([step("send"), step("send")]);
    assert.equal(reservations.filter((r) => !!r.attempt).length, 1);
    assert.equal(reservations.find((r) => !!r.attempt)?.chatId, "321");
    assert.equal((await step("send")).chatId, undefined);
    await db.exec(
      "update proposal_telegram_delivery set attempted_at = now() - interval '2 minutes'",
    );
    assert.equal((await step("send")).status, "uncertain");
    assert.equal((await step("invite", share, nonce)).issued, undefined);
    await db.exec("update proposal_telegram_delivery set state='failed'");
    assert.ok((await step("send")).attempt);
    await db.exec("update proposal_telegram_delivery set state='accepted'");
    assert.deepEqual(await step("send"), {
      status: "accepted",
      recipientName: "Ada @ada",
    });
    await db.query(
      "update proposal_share_links set token_hash=$1 where proposal_id=$2",
      [rotated, pid],
    );
    await assert.rejects(step("send"), /not found/);
    assert.deepEqual(await step("status", rotated), { status: "unlinked" });
    assert.equal((await step("invite", rotated, nonce)).issued, true);
    assert.equal(await connect(nonce), true);
    await db.exec(
      "select disconnect_proposal_telegram(321,'2026-12-02 09:00Z',1)",
    );
    assert.deepEqual(await step("send", rotated), { status: "unlinked" });
    await step("invite", rotated, nextNonce);
    await db.exec("update proposal_share_links set revoked_at=now()");
    assert.equal(await connect(nextNonce), false);
    await assert.rejects(step("send", rotated), /not found/);
  } finally {
    await db.close();
  }
});

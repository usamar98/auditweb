import assert from "node:assert/strict";
import { test } from "node:test";
import { hashToken, newToken } from "../lib/server/http";
import {
  getPublishedDelivery,
  openShareToken,
  sealShareToken,
} from "../lib/server/proposal-delivery";

test("an owner can reopen only the current link in its original workspace and proposal", (t) => {
  const original = process.env.SUPABASE_SERVICE_ROLE_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = original;
  });
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-only";
  const token = newToken(),
    digest = hashToken(token);
  const envelope = sealShareToken("workspace", "proposal", token);
  assert.notEqual(envelope, sealShareToken("workspace", "proposal", token));
  assert.equal(envelope.includes(token), false);
  assert.equal(
    openShareToken("workspace", "proposal", envelope, digest),
    token,
  );
  assert.equal(openShareToken("other", "proposal", envelope, digest), null);
  assert.equal(openShareToken("workspace", "other", envelope, digest), null);
  assert.equal(
    openShareToken("WORKSPACE", "PROPOSAL", envelope, digest),
    token,
  );
  assert.equal(
    openShareToken("workspace", "proposal", envelope, hashToken(newToken())),
    null,
  );
  assert.equal(openShareToken("workspace", "proposal", null, digest), null);
  process.env.SUPABASE_SERVICE_ROLE_KEY = "rotated-test-key";
  assert.equal(openShareToken("workspace", "proposal", envelope, digest), null);
});

test("delivery resolves an active workspace link to the site's canonical proposal URL", async (t) => {
  const env = {
    SUPABASE_SERVICE_ROLE_KEY: "local-test-only",
    NEXT_PUBLIC_SUPABASE_URL: "https://database.example.test",
    NEXT_PUBLIC_APP_URL: "https://app.example.test",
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
  const share = newToken();
  let active = true;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(
      input instanceof Request ? input.url : input.toString(),
    );
    assert.equal(url.origin, env.NEXT_PUBLIC_SUPABASE_URL);
    assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
    if (url.pathname.endsWith("/agency_branding"))
      return Response.json([{ name: "Example Studio" }]);
    assert.ok(url.pathname.endsWith("/proposal_share_links"));
    assert.equal(
      url.searchParams.get("proposals.workspace_id"),
      "eq.workspace",
    );
    assert.equal(url.searchParams.get("proposal_id"), "eq.proposal");
    assert.equal(url.searchParams.get("proposals.status"), "eq.published");
    assert.equal(url.searchParams.get("revoked_at"), "is.null");
    assert.equal(url.searchParams.get("token_hash"), "eq." + hashToken(share));
    return Response.json(
      active
        ? [
            {
              proposal_id: "proposal",
              proposals: { status: "published", title: "Website review" },
            },
          ]
        : [],
    );
  });
  assert.deepEqual(await getPublishedDelivery("workspace", "proposal", share), {
    title: "Website review",
    agencyName: "Example Studio",
    url: env.NEXT_PUBLIC_APP_URL + "/p/" + share,
  });
  active = false;
  await assert.rejects(
    getPublishedDelivery("workspace", "proposal", share),
    /no longer active/,
  );
});

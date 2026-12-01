import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { setTimeout as wait } from "node:timers/promises";

async function run() {
  const origin = process.env.NEXT_PUBLIC_APP_URL,
    db = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (
    !origin ||
    !db ||
    !key ||
    db !== process.env.PITCHAUDIT_TEST_PROJECT_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    !/^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(
      process.env.PITCHAUDIT_TEST_EMAIL_DOMAIN || "",
    )
  )
    throw Error("Configure a dedicated staging project and test email domain.");
  const jar = new Map<string, string>();
  const auth = createServerClient(db, key, {
    cookies: {
      getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
      setAll: (values) => {
        for (const { name, value } of values) jar.set(name, value);
      },
    },
  });
  const credentials = {
    email:
      "journey-" +
      randomUUID() +
      "@" +
      process.env.PITCHAUDIT_TEST_EMAIL_DOMAIN,
    password: randomBytes(24).toString("base64url"),
  };
  const signup = await auth.auth.signUp(credentials);
  assert.equal(signup.error, null, signup.error?.message);
  assert.ok(signup.data.user?.id);
  const admin = createClient(db, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const userId = signup.data.user.id;
  try {
    if (!signup.data.session) {
      const verified = await admin.auth.admin.updateUserById(userId, {
        email_confirm: true,
      });
      assert.equal(verified.error, null);
      assert.equal(
        (await auth.auth.signInWithPassword(credentials)).error,
        null,
      );
    }
    const call = async (path: string, data?: unknown, anonymous = false) => {
      const res = await fetch(origin + path, {
        method: data === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          origin,
          ...(anonymous
            ? {}
            : { cookie: Array.from(jar, ([k, v]) => k + "=" + v).join("; ") }),
        },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      const payload = await res.json();
      assert.ok(
        res.ok,
        path + " failed (" + res.status + "): " + (payload.error || ""),
      );
      return payload.data;
    };
    const workspace = await call("/api/workspace");
    assert.equal(workspace.metrics.prospects, 0);
    assert.equal(workspace.credits.allowance, 1);
    await call("/api/workspace/onboarding", {
      name: "Staging journey",
      services: ["SEO"],
    });
    const { id } = await call("/api/workspace/audit", {
      url: "https://example.com",
    });
    let audit = await call("/api/workspace/audits/" + id);
    const deadline = Date.now() + 180000;
    while (
      ["running", "queued"].includes(audit.audit.status) &&
      Date.now() < deadline
    ) {
      await wait(1500);
      audit = await call("/api/workspace/audits/" + id);
    }
    assert.equal(
      audit.audit.status,
      "completed",
      audit.audit.error || audit.audit.status,
    );
    assert.ok(audit.audit.result.raw.title);
    assert.ok(Number.isInteger(audit.audit.result.score.total));
    const design = await call("/api/workspace/redesign", { auditId: id });
    assert.ok(design.content.headline);
    const draft = await call("/api/workspace/proposal", {
      auditId: id,
      redesignId: design.id,
    });
    const link = await call("/api/workspace/publish", { id: draft.id });
    const publicDoc = await call("/api/p/" + link.token, undefined, true);
    assert.equal(publicDoc.proposal.status, "published");
    assert.ok(publicDoc.sections.length);
    await call("/api/workspace/revoke", { id: draft.id });
    assert.equal((await fetch(origin + "/api/p/" + link.token)).status, 404);
    assert.equal((await fetch(origin + "/api/workspace")).status, 401);
    console.log(
      "PASS hosted signup, session, provisioning, authenticated audit queue, real worker, concept, proposal, anonymous share, revocation and access denial.",
    );
    await call("/api/workspace/account-delete", { confirmation: "DELETE" });
  } finally {
    const existing = await admin.auth.admin.getUserById(userId);
    if (existing.data.user?.id === userId)
      assert.equal((await admin.auth.admin.deleteUser(userId)).error, null);
  }
}
run().catch((e) => {
  console.error(e instanceof Error ? e.message : "Staging journey failed");
  process.exitCode = 1;
});

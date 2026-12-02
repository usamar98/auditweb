import { test } from "node:test";
import assert from "node:assert/strict";
import { configureAuthSmtp } from "../scripts/auth-smtp";

const fixture = {
  projectRef: "abcdefghijabcdefghij",
  token: "test-management-credential",
  from: "SiteToPitch <accounts@example.com>",
  sendingKey: "test-resend-credential",
};

function provider(existing: Record<string, unknown> = {}) {
  const config: Record<string, unknown> = {
    disable_signup: false,
    external_email_enabled: true,
    mailer_autoconfirm: true,
    hook_send_email_enabled: false,
    smtp_host: null,
    smtp_pass: null,
    uri_allow_list: "https://existing.example/callback",
    mailer_templates_confirmation_content: "existing template",
    external_google_enabled: true,
    external_google_secret: "other-provider-secret",
    ...existing,
  };
  const patches: Record<string, unknown>[] = [];
  const request: typeof fetch = async (url, init) => {
    assert.ok(init);
    assert.equal(
      url,
      "https://api.supabase.com/v1/projects/" +
        fixture.projectRef +
        "/config/auth",
    );
    assert.equal(init?.redirect, "error");
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      "Bearer " + fixture.token,
    );
    if (init.method === "PATCH") {
      const patch = JSON.parse(String(init.body));
      patches.push(patch);
      Object.assign(config, patch);
      return Response.json({});
    }
    assert.equal(init.method, "GET");
    return Response.json({
      ...config,
      smtp_pass: config.smtp_pass ? "********" : null,
    });
  };
  return { config, patches, request };
}

test("SMTP preview, application and repeat application preserve unrelated Auth settings", async () => {
  const { config, patches, request } = provider();
  const preview = await configureAuthSmtp(fixture, request);
  assert.equal(preview.applied, false);
  assert.equal(patches.length, 0);
  assert.ok(preview.fields.includes("smtp_pass"));
  assert.ok(!JSON.stringify(preview).includes(fixture.sendingKey));

  const applied = await configureAuthSmtp({ ...fixture, apply: true }, request);
  assert.equal(applied.applied, true);
  assert.deepEqual(patches, [
    {
      smtp_admin_email: "accounts@example.com",
      smtp_sender_name: "SiteToPitch",
      smtp_host: "smtp.resend.com",
      smtp_port: "465",
      smtp_user: "resend",
      mailer_autoconfirm: false,
      smtp_pass: fixture.sendingKey,
    },
  ]);
  assert.equal(
    config.mailer_templates_confirmation_content,
    "existing template",
  );
  assert.equal(config.external_google_secret, "other-provider-secret");
  const next = await configureAuthSmtp(
    { ...fixture, sendingKey: undefined, apply: true },
    request,
  );
  assert.deepEqual(next.fields, []);
  assert.equal(patches.length, 1);
  await configureAuthSmtp(
    { ...fixture, sendingKey: "new-fixture-key", apply: true, rotateKey: true },
    request,
  );
  assert.deepEqual(patches[1], { smtp_pass: "new-fixture-key" });
});

test("SMTP setup requires an explicit transport replacement and honors existing enrollment and hook settings", async () => {
  const { patches, request } = provider({ smtp_host: "mail.example.com" });
  await assert.rejects(
    configureAuthSmtp({ ...fixture, apply: true }, request),
    /--replace-smtp/,
  );
  assert.equal(patches.length, 0);
  await configureAuthSmtp(
    { ...fixture, apply: true, replaceSmtp: true },
    request,
  );
  assert.equal(patches.length, 1);
  for (const config of [
    { disable_signup: true },
    { hook_send_email_enabled: true },
  ]) {
    const other = provider(config);
    await assert.rejects(
      configureAuthSmtp({ ...fixture, apply: true }, other.request),
      /disabled|Hook/,
    );
    assert.equal(other.patches.length, 0);
  }
});

test("invalid configuration, failed authentication and malformed provider replies are safe to report", async () => {
  const { patches, request } = provider();
  await assert.rejects(
    configureAuthSmtp({ ...fixture, projectRef: "../test" }, request),
    /project reference/,
  );
  await assert.rejects(
    configureAuthSmtp({ ...fixture, from: "example.com" }, request),
    /EMAIL_FROM/,
  );
  await assert.rejects(
    configureAuthSmtp({ ...fixture, sendingKey: "", apply: true }, request),
    /RESEND_API_KEY/,
  );
  assert.equal(patches.length, 0);
  const denied = () =>
    Promise.resolve(new Response("sensitive-provider-data", { status: 403 }));
  await assert.rejects(configureAuthSmtp(fixture, denied), {
    message: "Supabase Auth configuration GET returned HTTP 403.",
  });
  await assert.rejects(
    configureAuthSmtp(fixture, () =>
      Promise.resolve(new Response("sensitive-provider-data")),
    ),
    /incomplete Auth configuration/,
  );
});

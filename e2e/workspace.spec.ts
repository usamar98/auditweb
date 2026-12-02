import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { getActiveOffer } from "../lib/pricing";

test("Google sign-in has the SiteToPitch brand and a loaded Google mark on both entry pages", async ({
  page,
}) => {
  for (const path of ["/register", "/login"]) {
    await page.goto(path);
    await expect(
      page.getByRole("link", { name: "SiteToPitch homepage" }),
    ).toHaveText("SiteToPitch");
    const button = page.getByRole("button", {
      name: "Continue with Google",
      exact: true,
    });
    const logo = button.locator("img");
    await expect(button).toBeEnabled();
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute("src", /\/google-g\.png(?:\?.*)?$/);
    await expect(logo).toHaveAttribute("alt", "");
    await expect
      .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  }
});

test("private workspace requires sign-in and recovery is accessible", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Email address" }),
  ).toBeVisible();
});
test("registration and account controls fit the viewport", async ({ page }) => {
  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Create your workspace" }),
  ).toBeVisible();
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("example-only-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(
    page.getByRole("button", { name: "Create free account" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBeTruthy();
});
test("signup preserves the paid offer through sign-in and supports legacy links", async ({
  page,
}) => {
  await page.goto("/dashboard/billing?plan=agency&cycle=month");
  await expect(page).toHaveURL(/\/login\?offer=available$/);
  await page.goto("/register?offer=lifetime");
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/login\?offer=lifetime$/);
  await expect(
    page.getByRole("link", { name: "Create an account", exact: true }),
  ).toHaveAttribute("href", "/register?offer=lifetime");
  await page.goto("/register?plan=professional&cycle=year");
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveAttribute("href", "/login?offer=available");
  await page.goto("/register?plan=free");
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveAttribute("href", "/login");
});
test("a new agency audits a website, edits a concept, publishes and revokes a proposal", async ({
  page,
  context,
}) => {
  test.skip(
    process.env.PITCHAUDIT_E2E_LIVE !== "true",
    "Requires an isolated Supabase Auth, database, and running analysis worker.",
  );
  test.setTimeout(8 * 60_000);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY,
    domain = process.env.PITCHAUDIT_E2E_EMAIL_DOMAIN,
    target = process.env.PITCHAUDIT_E2E_TARGET_URL;
  if (!url || !key || !domain || !target)
    throw new Error(
      "Set the Supabase URL and service key, PITCHAUDIT_E2E_EMAIL_DOMAIN, and PITCHAUDIT_E2E_TARGET_URL for the live journey.",
    );
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = "pitchaudit-qa-" + randomUUID() + "@" + domain,
    password = randomUUID().replaceAll("-", "") + "aA5!";
  let userId: string | undefined;
  try {
    await page.goto("/register");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create free account" }).click();
    const profile = () =>
      db.from("profiles").select("id").eq("email", email).maybeSingle();
    await expect
      .poll(
        async () => {
          const r = await profile();
          if (r.error) throw r.error;
          userId = r.data?.id;
          return !!userId;
        },
        { timeout: 30000 },
      )
      .toBe(true);
    if (!page.url().endsWith("/onboarding")) {
      const { error } = await db.auth.admin.updateUserById(userId!, {
        email_confirm: true,
      });
      if (error) throw error;
    }
    await context.clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Who would you like to pitch?" }),
    ).toBeVisible();
    await expect(page.getByLabel("Workspace type")).toHaveValue("agency");
    await page.getByLabel("Workspace type").selectOption("solo");
    await page.getByLabel("Workspace name").fill("SiteToPitch QA Studio");
    await page.getByLabel("Services offered").fill("Web design, SEO");
    await page.getByRole("button", { name: "Find my first prospect" }).click();
    await expect(
      page.getByRole("heading", { name: "Discover", exact:true }),
    ).toBeVisible();
    await expect(page.locator(".wk-space-id small")).toHaveText("Solo workspace");
    await page.goto("/dashboard/settings");
    await expect(page.getByLabel("Workspace type")).toHaveValue("solo");
    await page.getByLabel("Workspace type").selectOption("agency");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.locator(".wk-space-id small")).toHaveText("Agency workspace");
    await page.reload();
    await expect(page.getByLabel("Workspace type")).toHaveValue("agency");
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "New audit", exact: true }).click();
    await page.getByRole("textbox", { name: "Website URL" }).fill(target);
    await page.getByRole("button", { name: "Start audit" }).click();
    await page
      .getByRole("button", { name: "Generate redesign" })
      .click({ timeout: 300000 });
    const snapshot = await (await page.request.get("/api/workspace")).json();
    const prospectId = String(snapshot.data.prospects[0].id);
    const intelligence = await page.request.get(
      "/api/prospect-intelligence?ids=" + prospectId,
    );
    expect(intelligence.ok()).toBe(true);
    expect(
      (await intelligence.json()).data[prospectId].category,
    ).toBeInstanceOf(Array);
    await page
      .getByLabel("Hero headline")
      .fill("A clearer way to get in touch.");
    await page
      .getByRole("button", { name: "Save and create proposal" })
      .click();
    await page.getByLabel("Proposal title").fill("Website project proposal");
    const proposalId = new URL(page.url()).pathname.split("/").pop()!;
    const pdfPath = "/api/workspace/proposals/" + proposalId + "/pdf";
    expect((await page.request.get(pdfPath)).status()).toBe(402);
    await page.getByRole("button", { name: "Publish and get link" }).click();
    const href = await page
      .getByRole("link", { name: "Open shared proposal" })
      .getAttribute("href");
    expect(href).toBeTruthy();
    const visitor = await context.browser()!.newContext();
    try {
      const shared = await visitor.newPage();
      await shared.goto(href!);
      await expect(
        shared.getByRole("heading", { name: "Website project proposal" }),
      ).toBeVisible();
      await shared.getByRole("button", { name: "Decline" }).click();
      const interactions = async () => {
        const result = await db
          .from("proposal_events")
          .select("id", { count: "exact", head: true })
          .eq("proposal_id", proposalId);
        if (result.error) throw result.error;
        return result.count || 0;
      };
      expect(await interactions()).toBe(0);
      await shared.reload();
      await shared.getByRole("button", { name: "Allow analytics" }).click();
      await expect.poll(interactions).toBeGreaterThan(0);
      await page.getByRole("button", { name: "Revoke link" }).click();
      await expect(
        page.getByText("The share link has been revoked."),
      ).toBeVisible();
      await shared.reload();
      await expect(shared.getByRole("main").getByRole("alert")).toContainText(
        /not found|unavailable/i,
      );
    } finally {
      await visitor.close();
    }
    await page.goto("/dashboard/billing");
    const lifetime = page
      .locator("article")
      .filter({
        has: page.getByRole("heading", { name: "Lifetime", exact: true }),
      });
    const monthly = page
      .locator("article")
      .filter({
        has: page.getByRole("heading", { name: "Monthly", exact: true }),
      });
    await expect(lifetime).toContainText("$199 one-time");
    await expect(monthly).toContainText("$199 / month");
    const open = getActiveOffer().id;
    await expect(
      (open === "lifetime" ? lifetime : monthly).getByRole("button"),
    ).toBeEnabled();
    await expect(
      (open === "lifetime" ? monthly : lifetime).getByRole("button"),
    ).toBeDisabled();
    // A disposable local plan fixture tests PDF entitlements independently of Stripe.
    if (["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      const w = await db
        .from("workspaces")
        .select("id")
        .eq("owner_id", userId!)
        .single();
      if (w.error) throw w.error;
      const paid = await db
        .from("subscriptions")
        .update({
          plan_id: "agency",
          status: "active",
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        })
        .eq("workspace_id", w.data.id);
      if (paid.error) throw paid.error;
      const pdf = await page.request.get(pdfPath);
      expect(pdf.ok()).toBe(true);
      expect(pdf.headers()["content-type"]).toContain("application/pdf");
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }
  } finally {
    if (userId) {
      const { error } = await db.auth.admin.deleteUser(userId);
      if (error) throw error;
    }
  }
});

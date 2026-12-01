import { test, expect } from "@playwright/test";
test("opportunity map, sample proposal and filtered market", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Find your next client before your competitors do.",
  );
  const preview = page.getByRole("group", { name: "Compare sample designs" });
  await preview.getByRole("button", { name: "Before" }).click();
  await expect(
    page.getByText("Estimate request buried below the fold"),
  ).toBeVisible();
  await preview.getByRole("button", { name: "Concept" }).click();
  await expect(
    page.getByAltText("Standing-seam metal roof on a cedar-clad home"),
  ).toBeVisible();
  await expect(
    page
      .locator(".roof-study")
      .getByRole("link", { name: "Design studio" }),
  ).toHaveAttribute("href", "/design");
  await page.getByRole("button", { name: "Select ClearFlow Plumbing" }).click();
  await page
    .getByRole("button", { name: "View sample report for ClearFlow Plumbing" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "ClearFlow Plumbing" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Proposal", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Suggested project scope" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close sample report" }).click();
  await page.getByLabel("Industry", { exact: true }).selectOption("HVAC");
  await expect(page.locator(".prospect-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".prospect-table tbody")).toContainText(
    "Hill Country HVAC",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("pricing switches at midnight in Pakistan with the page open", async ({
  page,
}) => {
  const before = new Date("2026-12-16T18:59:50Z");
  await page.clock.install({ time: before });
  await page.clock.pauseAt(new Date("2026-12-16T18:59:55Z"));
  await page.goto("/pricing");
  const lifetime = page.locator('[data-offer="lifetime"]');
  const monthly = page.locator('[data-offer="monthly"]');
  await expect(lifetime).toContainText("$199");
  await expect(monthly).toContainText("$99");
  await expect(lifetime.getByRole("link")).toHaveAttribute(
    "href",
    "/register?offer=lifetime",
  );
  await expect(monthly.getByRole("button")).toBeDisabled();
  await page.clock.fastForward(4999);
  await expect(monthly.getByRole("button")).toBeDisabled();
  await page.clock.fastForward(1);
  await expect(lifetime.getByRole("button")).toBeDisabled();
  await expect(monthly.getByRole("link")).toHaveAttribute(
    "href",
    "/register?offer=monthly",
  );
  await page.reload();
  await expect(monthly.getByRole("link")).toHaveAttribute(
    "href",
    "/register?offer=monthly",
  );
});
test("ROI and protected workspace", async ({ page }) => {
  await page.goto("/tools/website-roi-calculator");
  await expect(page.locator(".scenario-result>strong")).toHaveText("$1,500");
  await page
    .getByLabel("Proposed conversion rate (%)", { exact: true })
    .fill("4");
  await expect(page.locator(".scenario-result>strong")).toHaveText("$3,000");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

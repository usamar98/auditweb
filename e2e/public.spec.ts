import { test, expect } from "@playwright/test";
test("opportunity map, sample proposal and filtered market", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Find your next client before your competitors do.",
  );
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
test("pricing cycles, ROI and protected workspace", async ({ page }) => {
  await page.goto("/pricing");
  await page.getByRole("button", { name: "Monthly", exact: true }).click();
  await expect(page.locator(".plan-featured")).toContainText("$49");
  await page.goto("/tools/website-roi-calculator");
  await expect(page.locator(".scenario-result>strong")).toHaveText("$1,500");
  await page
    .getByLabel("Proposed conversion rate (%)", { exact: true })
    .fill("4");
  await expect(page.locator(".scenario-result>strong")).toHaveText("$3,000");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

import { test, expect } from "@playwright/test";
test("opportunity map, sample proposal and filtered market", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Find your next client before your competitors do.",
  );
  const market = page.locator("#opportunities");
  await expect(
    market.getByRole("button", { name: "Map", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const controls = market.getByRole("group", { name: "Map controls" });
  if (await controls.count()) {
    const zoomOut = controls.getByRole("button", { name: "Zoom out" });
    await expect(zoomOut).toBeDisabled();
    await controls.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoomOut).toBeEnabled();
    await controls.getByRole("button", { name: "Fit all locations" }).click();
    await expect(zoomOut).toBeDisabled();
    await market
      .getByRole("button", { name: "Select Oakline Landscaping on map" })
      .click();
    await expect(
      market.getByRole("button", {
        name: "View sample report for Oakline Landscaping",
      }),
    ).toBeVisible();
  }
  await market
    .getByRole("button", { name: "Show ClearFlow Plumbing on map" })
    .click();
  await expect(
    market.getByRole("link", {
      name: "Open illustrative location for ClearFlow Plumbing in Google Maps",
    }),
  ).toHaveAttribute("href", /query=30\.2806%2C-97\.7591/);
  await market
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
  await market.getByRole("button", { name: "Cards", exact: true }).click();
  await market.getByLabel("Industry", { exact: true }).selectOption("HVAC");
  const list = market.getByRole("list", { name: "Sample opportunities" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("Hill Country HVAC");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("hero motion runs automatically in view and respects reduced motion", async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const hero = page.locator(".launch-hero");
  const service = hero.locator(".launch-service span");
  const track = hero.locator(".pm-track").first();
  await expect(
    hero.getByRole("button", { name: /(?:pause|play).*motion/i }),
  ).toHaveCount(0);
  await expect(hero).toHaveAttribute("data-motion", "running");
  if (!isMobile) {
    const transform = () =>
      track.evaluate((node) => getComputedStyle(node).transform);
    const firstPosition = await transform();
    await expect.poll(transform).not.toBe(firstPosition);
  }
  const initial = await service.innerText();
  await page.clock.fastForward(4500);
  await expect(service).not.toHaveText(initial);

  await page.locator("#pricing").scrollIntoViewIfNeeded();
  await expect(hero).toHaveAttribute("data-motion", "paused");
  if (!isMobile)
    await expect(track).toHaveCSS("animation-play-state", "paused");
  const offscreen = await service.innerText();
  await page.clock.fastForward(4500);
  await expect(service).toHaveText(offscreen);
  await hero.scrollIntoViewIfNeeded();
  await expect(hero).toHaveAttribute("data-motion", "running");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(hero).toHaveAttribute("data-motion", "paused");
  await expect(track).toHaveCSS("animation-name", "none");
  await expect(service).toHaveCSS("animation-name", "none");
  const reduced = await service.innerText();
  await page.clock.fastForward(4500);
  await expect(service).toHaveText(reduced);
});
test("homepage navigation, FAQ and theme controls work", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const header = page.locator(".launch-header");
  await header.getByRole("button", { name: "Switch color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  if (isMobile) {
    await header.getByRole("button", { name: "Open navigation" }).click();
  }
  await header.getByRole("link", { name: "Pricing", exact: true }).click();
  await expect(page).toHaveURL(/#pricing$/);
  await expect(page.locator("#pricing")).toBeInViewport();
  if (isMobile)
    await expect(
      header.getByRole("button", { name: "Open navigation" }),
    ).toHaveAttribute("aria-expanded", "false");
  const faq = page.locator("#faq details").first();
  await faq.locator("summary").click();
  await expect(faq.locator("p")).toBeVisible();
  await page
    .locator("footer")
    .getByRole("button", { name: "Analytics preferences" })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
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
  await expect(lifetime.locator(".offer-price")).toHaveText(
    /\$199\s*USD · once/,
  );
  await expect(monthly.locator(".offer-price")).toHaveText(
    /\$199\s*USD \/ month/,
  );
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
test("the homepage countdown and purchase card switch together", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-16T18:59:40Z") });
  await page.clock.pauseAt(new Date("2026-12-16T18:59:55Z"));
  await page.goto("/#pricing");
  const pricing = page.locator("#pricing");
  await expect(
    pricing.getByText("Lifetime offer closes", { exact: true }),
  ).toBeVisible();
  await expect(
    pricing.getByRole("link", { name: "Get lifetime access" }),
  ).toHaveAttribute("href", "/register?offer=lifetime");
  await page.clock.fastForward(5000);
  await expect(
    pricing.getByText("Lifetime offer closes", { exact: true }),
  ).toHaveCount(0);
  await expect(
    pricing.getByRole("button", { name: "Lifetime offer closed" }),
  ).toBeDisabled();
  await expect(
    pricing.getByRole("link", { name: "Choose monthly access" }),
  ).toHaveAttribute("href", "/register?offer=monthly");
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

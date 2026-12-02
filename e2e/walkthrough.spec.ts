import { expect, test, type Locator, type Page } from "@playwright/test";

const steps = [
  "Find a prospect",
  "Check the evidence",
  "Compare the redesign",
  "Build the proposal",
];

async function enterWalkthrough(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page
    .getByRole("link", { name: "See how it works", exact: true })
    .click();
  await expect(page).toHaveURL(/#workflow$/);
  const walkthrough = page.getByRole("region", {
    name: "How a pitch comes together.",
  });
  const nav = walkthrough.getByRole("group", { name: "Walkthrough steps" });
  await expect(nav.getByRole("link")).toHaveCount(steps.length);
  return { walkthrough, nav };
}

async function activeStep(nav: Locator, walkthrough: Locator, name: string) {
  await expect(nav.locator('[aria-current="step"]')).toHaveCount(1);
  await expect(
    nav.getByRole("link", { name: new RegExp(name) }),
  ).toHaveAttribute("aria-current", "step");
  await expect(
    walkthrough.getByRole("article", { name, exact: true }),
  ).toBeInViewport();
}

// Use normal document scrolling in small increments so this check works with
// different card heights, font metrics and responsive layouts.
async function scrollUntil(
  page: Page,
  direction: 1 | -1,
  reached: () => Promise<boolean>,
) {
  const height = await page.evaluate(() => innerHeight);
  await page.mouse.move(8, height / 2);
  await expect
    .poll(
      async () => {
        if (await reached()) return true;
        await page.mouse.wheel(0, direction * Math.round(height / 5));
        return false;
      },
      { intervals: [100], timeout: 10000 },
    )
    .toBe(true);
}

test("ordinary scrolling tracks all four cards, pins the title, then releases it", async ({
  page,
}) => {
  const { walkthrough, nav } = await enterWalkthrough(page);
  const title = walkthrough.getByRole("heading", {
    level: 2,
    name: "How a pitch comes together.",
  });
  const nextSectionTitle = page.getByRole("heading", {
    level: 2,
    name: "How it works",
    exact: true,
  });
  const viewportHeight = await page.evaluate(() => innerHeight);

  await activeStep(nav, walkthrough, steps[0]);
  const orderedCards = walkthrough.getByRole("article");
  for (const [index, name] of steps.entries()) {
    await expect(orderedCards.nth(index)).toHaveAccessibleName(name);
  }

  let pinnedTitleY = 0;
  for (const [index, name] of steps.entries()) {
    const stepLink = nav.getByRole("link", { name: new RegExp(name) });
    await scrollUntil(
      page,
      1,
      async () => (await stepLink.getAttribute("aria-current")) === "step",
    );
    await activeStep(nav, walkthrough, name);
    await expect(title).toBeInViewport();
    if (index === 1)
      pinnedTitleY = await title.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
    if (index === 2) {
      const currentY = await title.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      expect(Math.abs(currentY - pinnedTitleY)).toBeLessThan(4);
    }
  }

  await scrollUntil(page, 1, () =>
    nextSectionTitle.evaluate(
      (el, height) => el.getBoundingClientRect().top < height * 0.4,
      viewportHeight,
    ),
  );
  await expect(nextSectionTitle).toBeInViewport();
  await expect(title).not.toBeInViewport();

  for (const name of [...steps].reverse()) {
    const stepLink = nav.getByRole("link", { name: new RegExp(name) });
    const card = walkthrough.getByRole("article", { name, exact: true });
    await scrollUntil(page, -1, async () => {
      if ((await stepLink.getAttribute("aria-current")) !== "step")
        return false;
      return card.evaluate((el) => {
        const { bottom, top } = el.getBoundingClientRect();
        return top < innerHeight && bottom > 0;
      });
    });
    await activeStep(nav, walkthrough, name);
  }
});

test("step links support keyboard and direct navigation; each preview offers distinct mobile and desktop layouts", async ({
  page,
}) => {
  const { walkthrough, nav } = await enterWalkthrough(page);
  const redesignLink = nav.getByRole("link", { name: /Compare the redesign/ });
  await redesignLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#pitch-redesign$/);
  await activeStep(nav, walkthrough, steps[2]);

  const redesign = walkthrough.getByRole("article", { name: steps[2] });
  const devices = redesign.getByRole("group", { name: "Preview device" });
  const versions = redesign.getByRole("group", {
    name: "Compare sample designs",
  });
  await expect(
    devices.getByRole("button", { name: "Desktop", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    versions.getByRole("button", { name: "Concept", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");

  for (const version of ["Before", "Concept"]) {
    const versionButton = versions.getByRole("button", {
      name: version,
      exact: true,
    });
    await versionButton.click();
    let desktopWidth = 0;
    for (const device of ["Desktop", "Mobile"]) {
      const deviceButton = devices.getByRole("button", {
        name: device,
        exact: true,
      });
      await deviceButton.click();
      await expect(deviceButton).toHaveAttribute("aria-pressed", "true");
      await expect(versionButton).toHaveAttribute("aria-pressed", "true");
      const frame = redesign.getByRole("img", {
        name: new RegExp("Lone Star Roofing.*" + device, "i"),
      });
      await expect(frame).toBeInViewport();
      const copy = frame.getByText(
        version === "Before" ? "Welcome to our website" : "Request an estimate",
        { exact: true },
      );
      const photo = frame.getByAltText(
        "Standing-seam metal roof on a cedar-clad home",
      );
      await expect(copy).toBeVisible();
      await expect(photo).toBeVisible();
      await expect(redesign.getByRole("status")).toContainText(
        version === "Before"
          ? "Estimate request buried below the fold"
          : "Estimate request visible on arrival",
      );
      const copyBox = await copy.boundingBox();
      const photoBox = await photo.boundingBox();
      if (!copyBox || !photoBox)
        throw new Error("The preview content has no visible layout.");
      const sameColumn =
        copyBox.x < photoBox.x + photoBox.width &&
        copyBox.x + copyBox.width > photoBox.x;
      expect(sameColumn).toBe(device === "Mobile");
      const width = await frame.evaluate(
        (el) => el.getBoundingClientRect().width,
      );
      if (device === "Desktop") desktopWidth = width;
      else expect(width).toBeLessThan(desktopWidth);
    }
  }
  await expect(
    redesign.getByRole("link", { name: "Design studio" }),
  ).toHaveAttribute("href", "/design");

  await nav.getByRole("link", { name: /Build the proposal/ }).click();
  await expect(page).toHaveURL(/#pitch-proposal$/);
  await activeStep(nav, walkthrough, steps[3]);
  await page.reload();
  await activeStep(nav, walkthrough, steps[3]);
});

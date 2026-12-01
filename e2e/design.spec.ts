import { expect, test } from "@playwright/test";

test("sample design comparison supports both viewports and a keyboard-controlled reveal", async ({
  page,
}) => {
  await page.goto("/design");
  await expect(
    page.getByRole("heading", { name: "Website redesigns, side by side." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Bench & Beam Custom joinery" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Bench & Beam" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Original design reveal" });
  await slider.focus();
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("45");
  await page.getByRole("button", { name: "Mobile viewport" }).click();
  await expect(
    page.getByRole("button", { name: "Mobile viewport" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("img", { name: /Bench & Beam compare sample/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Original", exact: true }).click();
  await expect(slider).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Open redesign studio" }),
  ).toHaveAttribute("href", "/dashboard/redesigns");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});

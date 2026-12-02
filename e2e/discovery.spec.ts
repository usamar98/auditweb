import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import type { Opportunity } from "../lib/discovery/types";

// Mount the actual route components and workspace shell. Only navigation and HTTP
// boundaries are replaced. No credentials, real billing, or test app routes are needed.
const origin = "http://discover.localhost";
let script: string;
let css: string;
test.beforeAll(async () => {
  const bundle = await build({
    entryPoints: ["e2e/fixtures/discovery-browser.tsx"],
    bundle: true,
    minify: true,
    write: false,
    jsx: "automatic",
    outdir: "fixture",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "fixture-navigation",
        setup(bundler) {
          bundler.onResolve(
            { filter: /^next\/(navigation|link)$/ },
            (args) => ({ path: args.path, namespace: "fixture" }),
          );
          bundler.onLoad(
            { filter: /.*/, namespace: "fixture" },
            ({ path }) => ({
              loader: "tsx",
              resolveDir: process.cwd(),
              contents:
                path === "next/link"
                  ? "export default function Link(props) { return <a {...props} />; }"
                  : "export const usePathname = () => location.pathname; export const useRouter = () => ({ push: (href) => location.assign(href), replace: (href) => location.replace(href), refresh: () => location.reload() });",
            }),
          );
        },
      },
    ],
  });
  script = bundle.outputFiles.find((file) => file.path.endsWith(".js"))!.text;
  css = bundle.outputFiles.find((file) => file.path.endsWith(".css"))!.text;
});

test("a niche and city lead to sourced matches, a persistent shortlist and an explicit audit choice", async ({
  page,
}) => {
  const checkedAt = "2026-12-02T12:00:00Z";
  const prospectId = "00000000-1111-4111-a111-000000000001";
  const rows = (["not_listed", "social_only", "website"] as const).map(
    (status, index): Opportunity => {
      const sourceUrl = "https://www.openstreetmap.org/node/" + (index + 1);
      return {
        id: "osm:node:" + index,
        name: ["Red Elm Plumbing", "Oak Street Plumbing", "Juniper Plumbing"][
          index
        ],
        url: status === "website" ? "https://juniper.example.com/" : null,
        socialUrl:
          status === "social_only" ? "https://www.facebook.com/fixture" : null,
        sourceUrl,
        evidence: [
          {
            label: "Listing observation",
            detail: "Business listing checked for a website.",
            url: sourceUrl,
            checkedAt,
          },
        ],
        source: "openstreetmap",
        industry: "Plumbing",
        location: "Austin, Texas",
        websiteStatus: status,
        checkedAt,
        priority: "medium",
        pitchAngle: "Confirm how customers can request a quote.",
        reviewCount: null,
        rating: null,
      };
    },
  );
  const fullMarket = [...rows, ...Array.from({length: 27}, (_, i) => ({
    ...rows[2], id: "fixture:extra:" + i, name: "Market fixture " + (i + 1),
  }))];
  const saved = new Map<string, Opportunity & { prospectId: string | null }>();
  const posts: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(origin + "/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/bundle.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: script,
      });
    if (pathname === "/bundle.css")
      return route.fulfill({ contentType: "text/css", body: css });
    if (pathname.startsWith("/dashboard/"))
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
      });
    const ok = (data: unknown) => route.fulfill({ json: { data } });
    if (pathname === "/api/workspace/discovery-cities")
      return ok({ cities: ["Austin, TX"] });
    if (pathname === "/api/workspace")
      return ok({
        workspace: { name: "Fixture agency", plan: "agency" },
        preferences: {
          industries: ["Roofing"],
          cities: ["Dallas"],
          countries: ["United States"],
        },
        credits: { allowance: 3, extra: 0 },
        prospects: [],
      });
    if (pathname === "/api/workspace/discovery-hub")
      return ok({
        saved: [...saved.values()],
        storageReady: true,
        markets: [{
          id: "existing-watch", industry: "Plumbing", city: "Austin, TX",
          country: "US", radiusKm: 5, lastCheckedAt: checkedAt, nextCheckAt: checkedAt,
          lastError: null, newCount: 0,
        }],
        savedPage: 1,
        savedTotal: saved.size,
        wins: [],
        matches: [],
        membership: Object.fromEntries(saved),
      });
    if (route.request().method() === "POST") {
      const action = pathname.split("/").pop()!;
      posts.push(action);
      const input = route.request().postDataJSON();
      if (action === "discover") {
        expect(input).toEqual({
          industry: "Plumbing",
          city: "Austin, TX",
          country: "US",
          radiusKm: 25,
        });
        return ok({
          results: fullMarket,
          provider: "openstreetmap",
          checkedAt,
          marketLabel: "Austin, Texas",
        });
      }
      if (action === "save-opportunity") {
        const item = input.opportunity as Opportunity;
        saved.set(item.id, {
          ...item,
          prospectId: item.websiteStatus === "website" ? prospectId : null,
        });
        return ok({ saved: true });
      }
      if (action === "unsave-opportunity") {
        saved.delete(input.id);
        return ok({ removed: true });
      }
      if (action === "audit") {
        expect(input).toEqual({ prospectId });
        return ok({ id: "confirmed" });
      }
    }
    return route.fulfill({ status: 404 });
  });
  const fits = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto(origin + "/dashboard/discover");
  await expect(button("Find opportunities")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Business niche")).toHaveValue("Roofing");
  await expect(page.getByLabel("City", { exact: true })).toHaveValue("Dallas");
  await expect(page.getByLabel("Country code")).toHaveValue("US");
  const radius = page.getByLabel("Search radius");
  await expect(radius).toHaveValue("15");
  await expect(page.getByLabel("Website", { exact: true })).toHaveCount(0);
  for (const label of ["Business niche", "City"]) {
    const input = page.getByLabel(label, { exact: true });
    const iconGap = () => input.evaluate((field) => {
      const icon = field.closest("label")?.querySelector("svg");
      if (!icon) throw new Error("Expected a leading field icon");
      const style = getComputedStyle(field);
      const textStart = field.getBoundingClientRect().left
        + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
      return textStart - icon.getBoundingClientRect().right;
    });
    expect(await iconGap(), `${label} value must clear its icon`).toBeGreaterThanOrEqual(6);
    await input.clear();
    await expect(input).toHaveAttribute("placeholder", /\S/);
    await expect(input).toHaveValue("");
    expect(await iconGap(), `${label} placeholder must clear its icon`).toBeGreaterThanOrEqual(6);
  }
  await button("Market watches").click();
  await button("Use this market").click();
  await expect(radius).toHaveValue("5");
  await page.getByLabel("Business niche").fill("Plumbing");
  await page.getByLabel("City", { exact: true }).fill("Aus");
  await expect(page.locator('#discovery-cities option[value="Austin, TX"]')).toHaveCount(1);
  await page.getByLabel("City", { exact: true }).fill("Austin, TX");
  await radius.selectOption("25");
  await button("Find businesses").click();
  await expect(page.getByRole("article")).toHaveCount(30);
  await expect(page.getByText(/30 businesses found within 25 km/)).toBeVisible();
  await expect(button("Watch this market")).toBeEnabled();
  await fits();
  for (const row of rows) {
    const card = page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: row.name }) });
    await expect(card.getByRole("link", { name: "Source" })).toHaveAttribute(
      "href",
      row.sourceUrl,
    );
    await expect(card.getByText("Dec 2, 2026", { exact: false })).toBeVisible();
  }
  for (const [index, label] of [
    "No website listed",
    "Social profile only",
    "Website listed",
  ].entries()) {
    await button(label).click();
    await expect(page.getByRole("article")).toHaveCount(index === 2 ? 28 : 1);
    await expect(
      page.getByRole("heading", { name: rows[index].name }),
    ).toBeVisible();
    if (index === 1)
      await expect(
        page.getByRole("link", { name: "Visit social profile" }),
      ).toHaveAttribute("href", rows[index].socialUrl!);
    else {
      await button("Save lead: " + rows[index].name).click();
      await expect(
        button("Remove from shortlist: " + rows[index].name),
      ).toBeEnabled();
    }
  }
  await button("Shortlist").click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.reload();
  await button("Shortlist").click();
  const withoutWebsite = page
    .getByRole("article")
    .filter({ hasText: rows[0].name });
  await expect(withoutWebsite).toContainText("No website listed");
  await expect(withoutWebsite.getByRole("link", { name: /audit/ })).toHaveCount(
    0,
  );
  await expect(
    withoutWebsite.getByRole("link", { name: "Source" }),
  ).toHaveAttribute("href", rows[0].sourceUrl);
  await fits();
  await button("Remove from shortlist: " + rows[0].name).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await button("Import").click();
  await expect(page.getByLabel("Website", { exact: true })).toBeVisible();
  await button("Paste URLs").click();
  await expect(page.getByLabel("Website URLs", { exact: false })).toBeVisible();
  await button("Import CSV").click();
  await expect(page.locator('input[type="file"]')).toBeVisible();
  await button("Shortlist").click();
  await page.getByRole("link", { name: "Review audit · 1 credit" }).click();
  await expect(
    page.getByRole("heading", { name: "New website audit" }),
  ).toBeVisible();
  await expect(page.getByLabel("Choose a prospect")).toHaveValue(prospectId);
  await expect(
    page.getByText("1 sales package credit", { exact: true }),
  ).toBeVisible();
  expect(posts).not.toContain("audit");
  await button("Start audit").click();
  await expect(page).toHaveURL(/\/dashboard\/audits\/confirmed$/);
  expect(posts.filter((post) => post === "audit")).toHaveLength(1);
  expect(errors).toEqual([]);
});

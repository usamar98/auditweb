import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { radarScores, type Opportunity } from "../lib/radar/model";

const origin = "http://radar.localhost";
let pageHtml = "";
test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
    import {createRoot} from "react-dom/client";import {BuyerRadar} from "./components/radar/dashboard";import "./app/workspace.css";
    createRoot(document.getElementById("root")).render(<BuyerRadar/>);`,
    },
    outdir: "fixture",
    write: false,
    bundle: true,
    minify: true,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "router",
        setup(b) {
          b.onResolve({ filter: /^next\/(navigation|link)$/ }, (args) => ({
            path: args.path,
            namespace: "stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
            contents:
              args.path === "next/navigation"
                ? "export const useRouter=()=>({push:u=>location.assign(u)})"
                : "export default function Link(p){return <a {...p}/>} ",
            resolveDir: process.cwd(),
            loader: "tsx",
          }));
        },
      },
    ],
  });
  const js = bundle.outputFiles.find((f) => f.path.endsWith(".js"))!.text,
    css = bundle.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
  pageHtml =
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}' +
    css +
    '</style><main id="root" class="wk-shell"></main><script>' +
    js.replaceAll("</script", "<\\/script") +
    "</script>";
});
test("agency reviews sourced evidence, saves the tender, filters views and respects a missing website", async ({
  page,
}) => {
  const now = new Date().toISOString(),
    o: Opportunity = {
      id: "5ed0e1fe-3486-42d2-9331-9558bc3f807a",
      workspace_id: null,
      source: "uk-ft",
      external_id: "test-case",
      source_url: "https://provider.example/record",
      title: "Website redevelopment for a test public body",
      summary: "Website redesign tender",
      buyer: "Test buyer",
      website: null,
      service: "Website redesign",
      industry: null,
      location: "London",
      country: "GB",
      published_at: now,
      verified_at: now,
      deadline: null,
      budget_min: null,
      budget_max: null,
      budget_estimate: null,
      currency: null,
      budget_status: "unknown",
      classification: "Public RFP or tender",
      status: "open",
      source_status: "available",
      evidence: "The buyer seeks a website redesign.",
      business_contact: null,
      created_at: now,
      updated_source_at: now,
    };
  let saved = false;
  await page.route(origin + "/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname === "/api/radar") {
      if (req.method() === "POST") {
        saved = req.postDataJSON().action === "save";
        await route.fulfill({ json: { data: {} } });
        return;
      }
      const filters = JSON.parse(url.searchParams.get("filters") || "{}");
      const rows =
        filters.country === "US"
          ? []
          : [
              {
                ...o,
                prospectId: null,
                active: true,
                saved,
                canVerify: false,
                scores: radarScores(o, ["Website redesign"]),
              },
            ];
      await route.fulfill({
        json: {
          data: {
            rows,
            total: rows.length,
            page: 1,
            pageSize: 20,
            enabled: true,
            searches: [],
            counts: {
              new: 1,
              active: 1,
              relevant: 1,
              today: 1,
              saved: Number(saved),
              budget: 0,
            },
            state: { last_success: now, last_error: null, watermark: now },
          },
        },
      });
      return;
    }
    await route.fulfill({ body: pageHtml, contentType: "text/html" });
  });
  await page.goto(origin + "/dashboard/radar");
  await expect(
    page.getByRole("heading", { name: "Active Buyer Radar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Evidence & actions" }).click();
  await expect(
    page.getByRole("link", { name: "View original source" }),
  ).toHaveAttribute("href", o.source_url);
  await expect(
    page.getByLabel("Next step").locator('option[value="audit"]'),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Save opportunity" }).click();
  await expect(
    page.getByRole("button", { name: "Remove bookmark" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await page.getByText("Filter opportunities", { exact: true }).click();
  await page.getByLabel("Country code", { exact: true }).first().fill("US");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByRole("heading", { name: "No matching opportunities" }),
  ).toBeVisible();
});

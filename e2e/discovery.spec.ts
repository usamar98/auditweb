import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import type { Opportunity } from "../lib/discovery/types";

// Mount the actual route components and workspace shell. Only navigation and HTTP
// boundaries are replaced. No credentials, real billing, or test app routes are needed.
const origin = "http://discover.localhost";
let script: string;
let css: string;
async function discoveryBundle(ads = false) {
  const bundle = await build({
    entryPoints: ["e2e/fixtures/discovery-browser.tsx"],
    bundle: true,
    minify: true,
    write: false,
    jsx: "automatic",
    outdir: "fixture",
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env": JSON.stringify(ads ? {
        DATAFORSEO_ADS_ENABLED: "true",
        DATAFORSEO_LOGIN: "fixture",
        DATAFORSEO_PASSWORD: "fixture",
      } : {}),
    },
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
                  : `import {useSyncExternalStore} from "react";
                    const router = {push:(href)=>location.assign(href),replace:(href)=>location.replace(href),refresh:()=>location.reload()};
                    for(const name of ["pushState","replaceState"]){
                      const original=history[name].bind(history);
                      history[name]=(...args)=>{original(...args);window.dispatchEvent(new Event("popstate"));};
                    }
                    const subscribe=notify=>{window.addEventListener("popstate",notify);return ()=>window.removeEventListener("popstate",notify);};
                    export const usePathname=()=>location.pathname;
                    export const useRouter=()=>router;
                    export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(subscribe,()=>location.search));`,
            }),
          );
        },
      },
    ],
  });
  return {
    script: bundle.outputFiles.find((file) => file.path.endsWith(".js"))!.text,
    css: bundle.outputFiles.find((file) => file.path.endsWith(".css"))!.text,
  };
}
test.beforeAll(async () => {
  ({ script, css } = await discoveryBundle());
});

test("workspace tools and keyboard search are available without running a lead search", async ({ page, isMobile }) => {
  await page.route(origin + "/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/bundle.js") return route.fulfill({ contentType: "application/javascript", body: script });
    if (path === "/bundle.css") return route.fulfill({ contentType: "text/css", body: css });
    if (path === "/dashboard/branding") return route.fulfill({ contentType: "text/html", body: "<h1>Branding</h1>" });
    if (path === "/dashboard/discover") return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>body{margin:0}</style><div id="root"></div><script src="/bundle.js"></script>',
    });
    if (path === "/api/workspace") return route.fulfill({ json: { data: {
      workspace: { name: "Fixture agency", plan: "agency" },
      preferences: {}, credits: { allowance: 2, extra: 0 },
      prospects: [{ id: "oak", name: "Oak Dental", location: "Leeds" }],
    } } });
    if (path === "/api/workspace/discovery-hub") return route.fulfill({ json: { data: {
      markets: [], wins: [], saved: [], matches: [], membership: {}, storageReady: true, savedTotal: 0,
    } } });
    return route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/dashboard/discover");
  await expect(page.getByRole("button", { name: "Find businesses" })).toBeVisible();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  if (isMobile) await button("Open navigation").click();
  const workspace = page.getByRole("navigation",{name:"Workspace",exact:true});
  await expect(workspace.getByRole("link")).toHaveText(["Dashboard","Leads","Pitch Studio","Settings"]);
  await expect(workspace.getByRole("link",{name:"Leads"})).toHaveAttribute("aria-current","page");
  if (isMobile) {
    await page.keyboard.press("Escape");
    await expect(button("Open navigation")).toBeFocused();
  }
  await expect(page).toHaveURL(origin + "/dashboard/discover");
  await button("Search workspace").click();
  const dialog = page.getByRole("dialog", { name: "Search workspace" });
  const input = dialog.getByRole("textbox");
  await expect(input).toBeFocused();
  await input.fill("leeds");
  const match = dialog.getByRole("link", { name: "Oak Dental" });
  await expect(match).toHaveAttribute("href", "/dashboard/leads?view=pipeline&prospect=oak");
  await input.press("ArrowDown");
  await expect(match).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Oak Dental")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await expect(input).toHaveValue("");
  await input.fill("branding");
  await input.press("Enter");
  await expect(page).toHaveURL(origin + "/dashboard/branding");
});

test("advertiser search by city or state finds sponsored placements, checks the linked page and saves the prospect", async ({ page, isMobile }) => {
  const stamp = "2026-12-03T12:45:00Z";
  const sourceUrl = "https://www.google.com/search?q=roofing";
  const landingUrl = "https://fixture.example.com/inspection";
  const creativeUrl = "https://adstransparency.google.com/advertiser/AR123/creative/CR456";
  const google = {
    platform:"google", headline:"Book a roof inspection", copy:"Book online today",
    adUrl:landingUrl, adUrlKind:"destination", landingUrl, sourceUrl, observedAt:stamp,
  };
  const bing = {
    ...google, platform:"bing", adUrl:"https://www.bing.com/aclick?ld=abc", adUrlKind:"sponsored",
    sourceUrl:"https://www.bing.com/search?q=roofing",
  };
  const archive = {
    ...google, platform:"transparency", headline:"", copy:"", landingUrl:null, adUrl:creativeUrl,
    adUrlKind:"creative", sourceUrl:creativeUrl, lastShown:"2026-11-27T11:00:00Z",
  };
  const yahoo = {
    ...google, platform:"yahoo", headline:"Cedar roofing", copy:"", adUrl:null,
    adUrlKind:null, landingUrl:null, sourceUrl:"https://search.yahoo.com/search?p=roofing",
  };
  const submits: unknown[] = [];
  let enabled = true;
  await page.route(origin + "/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: {data} });
    if (path === "/bundle.js") return route.fulfill({contentType:"application/javascript",body:script});
    if (path === "/bundle.css") return route.fulfill({contentType:"text/css",body:css});
    if (path === "/dashboard/ads") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0}</style><div id="root"></div><script src="/bundle.js"></script>'});
    if (path === "/api/workspace") return ok({workspace:{name:"Fixture agency",plan:"agency"},preferences:{industries:["Roofing"],cities:["Austin"],countries:["United States"]},prospects:[],credits:{allowance:1,extra:0}});
    if (path === "/api/workspace/ad-opportunities/locations") {
      const {searchParams} = new URL(route.request().url());
      if (searchParams.get("q")?.toLowerCase().startsWith("new")) return ok({items:[
        {kind:"city",value:"New York City, NY",label:"New York City, NY"},
        {kind:"state",value:"New York",label:"New York"},
      ]});
      return ok({items:[{kind:"city",value:"Austin, TX",label:"Austin, TX"}]});
    }
    if (path === "/api/workspace/ad-opportunities/save") {
      expect(route.request().postDataJSON()).toEqual({token:"signed-fixture"});
      return ok({prospectId:"roof-fixture"});
    }
    if (path !== "/api/workspace/ad-opportunities/search") return route.fulfill({status:404});
    if (route.request().method() === "GET") return ok({enabled,eligible:true,maximum:20});
    const body = route.request().postDataJSON();
    submits.push(body);
    if (body.city === "Austin") return route.fulfill({status:422,json:{error:"Choose Austin, TX or Austin, MN."}});
    const statewide = body.locationKind === "state" || body.city === "TX";
    return ok({location:body.city === "TX" ? "Texas, US" : body.city, locationKind:statewide ? "state" : "city", searchedAt:stamp,sources:[
      {platform:"google",status:"ok"},{platform:"bing",status:"ok"},{platform:"yahoo",status:statewide ? "skipped" : "ok"},
      {platform:"transparency",status:body.niche === "No ads" ? "skipped" : "partial"},
    ],results:body.niche === "No ads" ? [] : [
      {...google,id:"a",business:"Roof Company",domain:"fixture.example.com",placements:[google,bing,archive],saveToken:"signed-fixture",
        landing:{status:"checked",url:landingUrl,checkedAt:stamp,summary:"Booking link detected",signals:[{label:"Offer terms on the page",value:"inspection"}]}},
      {...yahoo,id:"b",business:"Cedar Company",domain:"cedar.example.com",placements:[yahoo],saveToken:null,landing:null},
    ]});
  });
  await page.goto(origin + "/dashboard/ads");
  const search = page.getByRole("button", {name:"Search advertisers",exact:true});
  await expect(page.getByLabel("Business niche")).toHaveValue("Roofing");
  await expect(page.getByLabel("Country code")).toHaveValue("US");
  expect(submits).toHaveLength(0);
  await search.click();
  await expect(page.getByRole("alert")).toContainText("Austin, TX");
  const location = page.getByRole("combobox",{name:"City or state",exact:true});
  await location.fill("Austin, TX");
  await search.click();
  await expect(page.getByRole("heading",{name:"Advertiser results for Austin, TX"})).toBeVisible();
  await expect(page.getByRole("list",{name:"Source availability"})).toContainText("Some lookups were unavailable");
  expect(submits[1]).toEqual({niche:"Roofing",city:"Austin, TX",country:"US",locationKind:"auto"});
  const ad = page.getByRole("article",{name:"Roof Company"});
  const googleRow = ad.getByRole("listitem").filter({has:page.getByRole("heading",{name:"Google Search"})});
  await expect(googleRow.getByRole("link",{name:"View search source"})).toHaveAttribute("href",sourceUrl);
  const bingRow = ad.getByRole("listitem").filter({has:page.getByRole("heading",{name:/^Bing/})});
  await expect(bingRow.getByRole("link",{name:"View sponsored link"})).toHaveAttribute("href",bing.adUrl);
  const archiveRow = ad.getByRole("listitem").filter({has:page.getByRole("heading",{name:"Google Ads Transparency Center"})});
  await expect(archiveRow).toContainText("Country-level archive");
  await expect(archiveRow.getByRole("link",{name:"View original ad"})).toHaveAttribute("href",creativeUrl);
  await expect(archiveRow.getByRole("link")).toHaveCount(1);
  await expect(archiveRow.locator("time")).toHaveAttribute("datetime",archive.lastShown);
  await expect(ad.getByRole("link",{name:"Open ad destination"})).toHaveAttribute("href",landingUrl);
  await ad.getByText("See page evidence").click();
  await expect(ad.getByText("Offer terms on the page")).toBeVisible();
  await ad.getByRole("button",{name:"Save prospect"}).click();
  await expect(ad.getByRole("link",{name:"Open saved prospect"})).toHaveAttribute("href","/dashboard/prospects/roof-fixture");
  const unavailable = page.getByRole("article",{name:"Cedar Company"});
  await expect(unavailable.getByRole("heading",{name:/^Yahoo/})).toBeVisible();
  await expect(unavailable.getByText("Direct ad link unavailable")).toBeVisible();
  await expect(unavailable.getByText("Landing page check unavailable")).toBeVisible();
  await expect(unavailable.getByRole("link")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await location.fill("New");
  await expect(page.getByRole("option",{name:"New York City, NY City"})).toBeVisible();
  const stateOption = page.getByRole("option",{name:"New York State / province"});
  if (isMobile) await stateOption.tap();
  else await stateOption.click();
  await expect(location).toHaveValue("New York");
  await search.click();
  await expect(page.getByRole("heading",{name:"Statewide advertiser results for New York",exact:true})).toBeVisible();
  await expect(page.getByRole("list",{name:"Source availability"})).toContainText("Location targeting unavailable for this area");
  expect(submits.at(-1)).toEqual({niche:"Roofing",city:"New York",country:"US",locationKind:"state"});
  await location.fill("New");
  await expect(page.getByRole("listbox",{name:"Matching locations"})).toBeVisible();
  await location.press("ArrowDown");
  await location.press("Enter");
  await expect(location).toHaveValue("New York City, NY");
  await search.click();
  await expect(page.getByRole("heading",{name:"Advertiser results for New York City, NY"})).toBeVisible();
  expect(submits.at(-1)).toEqual({niche:"Roofing",city:"New York City, NY",country:"US",locationKind:"city"});
  await location.fill("TX");
  await search.click();
  await expect(page.getByRole("heading",{name:"Statewide advertiser results for Texas, US"})).toBeVisible();
  expect(submits.at(-1)).toEqual({niche:"Roofing",city:"TX",country:"US",locationKind:"auto"});
  await page.getByLabel("Business niche").fill("No ads");
  await search.click();
  await expect(page.getByRole("heading",{name:"No matching ads found"})).toBeVisible();
  await expect(page.getByRole("list",{name:"Source availability"})).toContainText("Skipped for this search");
  await expect(ad).toHaveCount(0);
  enabled = false;
  await page.reload();
  await expect(page.getByRole("link",{name:"View integration status"})).toBeVisible();
  await expect(search).toHaveCount(0);
  await page.getByRole("navigation",{name:"Ad opportunity views"}).getByRole("button",{name:"Review an ad manually"}).click();
  await expect(page.getByRole("link",{name:"Find a prospect first"})).toBeVisible();
});

test("a niche and city lead to sourced matches, a persistent shortlist and an explicit audit choice", async ({
  page,
  isMobile,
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
  const fullMarket = [
    ...rows,
    ...Array.from({ length: 27 }, (_, i) => ({
      ...rows[2],
      id: "fixture:extra:" + i,
      name: "Market fixture " + (i + 1),
    })),
  ];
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
    if (pathname === "/api/prospect-intelligence") return ok({});
    if (pathname === "/api/radar/discover") return ok({ results: [], total: 0 });
    if (pathname === "/api/workspace/discovery-cities") {
      const params = new URL(route.request().url()).searchParams;
      return ok({
        cities:
          params.get("country") === "PK"
            ? ["Karachi"]
            : ["Austin, TX", "Austin, MN"],
      });
    }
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
        markets: [
          {
            id: "existing-watch",
            industry: "Plumbing",
            city: "Austin, TX",
            country: "US",
            radiusKm: 5,
            lastCheckedAt: checkedAt,
            nextCheckAt: checkedAt,
            lastError: null,
            newCount: 0,
          },
        ],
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
        if (input.industry === "Dentists") {
          expect(input).toEqual({
            industry: "Dentists",
            city: "Karachi",
            country: "PK",
            radiusKm: 15,
          });
          return ok({ results: [], provider: "openstreetmap", checkedAt });
        }
        expect(input).toEqual({
          industry: "Plumbing",
          city: "Austin, TX",
          country: "US",
          radiusKm: posts.length === 2 ? 25 : null,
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
  await expect(button("Discover")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Business niche")).toHaveValue("Roofing");
  await expect(page.getByLabel("City", { exact: true })).toHaveValue("Dallas");
  const country = page.getByRole("combobox", { name: "Country", exact: true });
  await expect(country).toHaveValue("US");
  await expect(country.locator("option:checked")).toHaveText("United States");
  const radius = page.getByLabel("Search radius");
  await expect(radius).toHaveValue("15");
  await expect(page.getByLabel("Website", { exact: true })).toHaveCount(0);
  for (const label of ["Business niche", "City"]) {
    const input = page.getByLabel(label, { exact: true });
    const iconGap = () =>
      input.evaluate((field) => {
        const icon = field.closest("label")?.querySelector("svg");
        if (!icon) throw new Error("Expected a leading field icon");
        const style = getComputedStyle(field);
        const textStart =
          field.getBoundingClientRect().left +
          parseFloat(style.borderLeftWidth) +
          parseFloat(style.paddingLeft);
        return textStart - icon.getBoundingClientRect().right;
      });
    expect(
      await iconGap(),
      `${label} value must clear its icon`,
    ).toBeGreaterThanOrEqual(6);
    await input.clear();
    await expect(input).toHaveAttribute("placeholder", /\S/);
    await expect(input).toHaveValue("");
    expect(
      await iconGap(),
      `${label} placeholder must clear its icon`,
    ).toBeGreaterThanOrEqual(6);
  }
  await country.selectOption({ label: "Pakistan" });
  await button("Dentists").click();
  await expect(page.getByLabel("Business niche")).toHaveValue("Dentists");
  const city = page.getByRole("combobox", { name: "City", exact: true });
  await expect(city).toBeFocused();
  const karachi = page.getByRole("option", { name: "Karachi" });
  if (isMobile) await karachi.tap();
  else await karachi.click();
  await expect(city).toHaveValue("Karachi");
  await expect(
    page.getByRole("listbox", { name: "Matching cities" }),
  ).toHaveCount(0);
  expect(posts).toEqual([]);
  await button("Find businesses").click();
  await expect(
    page.getByRole("heading", { name: "No listings found for this search" }),
  ).toBeVisible();
  await button("Set search radius to 25 km").click();
  await expect(radius).toHaveValue("25");
  await expect(city).toHaveValue("Karachi");
  expect(posts).toEqual(["discover"]);
  await button("More options").click();
  await page
    .getByLabel("Service preset")
    .selectOption({ label: "Roofing · mobile experience" });
  await fits();
  await button("More options").click();
  await expect(button("Clear options")).toBeVisible();
  await fits();
  await button("Alerts").click();
  await button("Use this market").click();
  await expect(radius).toHaveValue("5");
  await expect(country).toHaveValue("US");
  await expect(button("Clear options")).toHaveCount(0);
  await page.getByLabel("Business niche").fill("Plum");
  await page.getByRole("option", { name: "Plumbing", exact: true }).click();
  await city.fill("Aus");
  await expect(page.getByRole("option", { name: "Austin, TX" })).toBeVisible();
  await city.press("ArrowDown");
  await city.press("Enter");
  await expect(city).toHaveValue("Austin, TX");
  expect(posts).toEqual(["discover"]);
  await radius.selectOption("25");
  await button("Find businesses").click();
  await expect(page.getByRole("article")).toHaveCount(30);
  await expect(
    page.getByText(/30 businesses found within 25 km/),
  ).toBeVisible();
  await expect(button("Watch this market")).toBeEnabled();
  await expect(button("Website available")).toContainText("28");
  await page
    .getByRole("searchbox", { name: "Filter results by name" })
    .fill("JUNIPER");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(button("Website available")).toContainText("1");
  await page.getByText("Research filters", { exact: true }).click();
  await fits();
  const platform = page.getByRole("combobox", {
    name: "Platform",
    exact: true,
  });
  await platform.selectOption("WordPress");
  await expect(
    page.getByRole("heading", { name: "No matches for these filters" }),
  ).toBeVisible();
  await button("Show all 30 businesses").click();
  await expect(page.getByRole("article")).toHaveCount(30);
  await expect(platform).toHaveValue("");
  await page.getByText("Research filters", { exact: true }).click();
  expect(posts).toEqual(["discover", "discover"]);
  await button("Edit search").click();
  await radius.selectOption({ label: "No radius" });
  await expect(page.getByText(/Search across the selected city/)).toBeVisible();
  expect(posts).toEqual(["discover", "discover"]);
  await button("Find businesses").click();
  await expect(
    page.getByText(/30 businesses found in the selected city/),
  ).toBeVisible();
  await expect(button("Watch this market")).toHaveCount(0);
  await expect(
    page.getByText(/Choose a distance to enable weekly watches/),
  ).toBeVisible();
  await expect(page.getByText(/within .* km/)).toHaveCount(0);
  await expect(page.getByRole("article")).toHaveCount(30);
  expect(posts).toEqual(["discover", "discover", "discover"]);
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
    "Website unverified",
    "Social profile listed",
    "Website available",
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
  await button("Saved").click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.reload();
  await button("Saved").click();
  const withoutWebsite = page
    .getByRole("article")
    .filter({ hasText: rows[0].name });
  await expect(withoutWebsite).toContainText("Website unverified");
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
  await button("Saved").click();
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
  await expect(page.getByRole("dialog",{name:"Website audit"})).toBeVisible();
  await expect(page).toHaveURL(/view=saved/);
  await button("Close lead panel").click();
  await expect(button("Saved")).toHaveAttribute("aria-pressed","true");
  expect(posts.filter((post) => post === "audit")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a prospect workspace keeps contact sources, competitor reports and draft attachments together",async({page})=>{
  const pid="11111111-1111-4111-8111-111111111111",peer="22222222-2222-4222-8222-222222222222",date="2026-12-02T12:00:00.000Z";
  const prospect={id:pid,name:"Fixture Roofing",url:"https://fixture.example.com/",status:"Qualified",tags:[]};
  const contact={id:"fixture-contact",kind:"email",value:"info@fixture.example.com",source_url:prospect.url,verification:"Published business mailbox · deliverability untested",observed_at:date};
  const adEvidence={id:"sponsored-ad:fixture",location:"Ad shown in Austin, TX, US",checkedAt:date,evidence:[
    {label:"Sponsored Google Search result",detail:"Free roof inspections this week",url:"https://www.google.com/search?q=roofing",checkedAt:date},
    {label:"Advertised destination",detail:"Book an inspection",url:"https://fixture.example.com/inspection",checkedAt:date},
    {label:"Landing-page check",detail:"The booking offer is visible on the page.",url:"https://fixture.example.com/inspection",checkedAt:date},
  ]};
  const report={sites:[{id:pid,name:prospect.name,url:prospect.url,date},{id:peer,name:"Peer Roofing",url:"https://peer.example.com",date}],rows:[{label:"Mobile performance",values:[null,91]}],advantages:[],weaknesses:[],recommendations:[],packages:[],pitch:"Compare the observed enquiry paths."};
  let enriched=false,compared=false,attached=false;
  await page.route(origin+"/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/bundle.js")return route.fulfill({contentType:"application/javascript",body:script});
    if(path==="/bundle.css")return route.fulfill({contentType:"text/css",body:css});
    if(path.startsWith("/dashboard/"))return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/bundle.css"><main id="root"></main><script src="/bundle.js"></script>'});
    const ok=(data:unknown)=>route.fulfill({json:{data}});
    if(path==="/api/workspace")return ok({workspace:{plan:"agency",name:"Fixture agency"},preferences:{},credits:{allowance:1,extra:0},prospects:[]});
    if(path==="/api/research")return ok({items:[{id:peer,name:"Peer Roofing",url:"https://peer.example.com"}]});
    if(path!=="/api/research/"+pid)return ok({});
    if(route.request().method()==="GET")return ok({prospect,source:"import",contacts:enriched?[contact]:[],sponsoredAds:[adEvidence],radar:[],scores:[],technologies:[],findings:[],audits:[],designs:[],drafts:[],notes:[],observedAt:null,reviewedUrl:null,proposals:[{id:"draft",title:"Existing draft",status:"draft",created_at:date}],reports:compared?[{id:"report",created_at:date,report}]:[]});
    const input=route.request().postDataJSON();
    if(input.action==="enrich"){enriched=true;return ok({count:1});}
    if(input.action==="compare"){expect(input.peers).toEqual([peer]);compared=true;return ok({id:"report"});}
    if(input.action==="attach"){expect(input).toEqual({action:"attach",reportId:"report",proposalId:"draft"});attached=true;return ok({id:"draft"});}
    if(input.action==="remove"){expect(input.suppress).toBe(true);enriched=false;return ok({saved:true});}
    throw new Error("Unexpected action");
  });
  await page.goto(origin+"/dashboard/prospects/"+pid+"#contacts");
  await expect(page.getByRole("heading",{name:"Saved ad observations"})).toBeAttached();
  await expect(page.getByRole("link",{name:"View localized Google results"})).toHaveAttribute("href",adEvidence.evidence[0].url);
  await expect(page.getByRole("link",{name:"Open advertised destination"})).toHaveAttribute("href",adEvidence.evidence[1].url);
  await expect(page.getByText(adEvidence.evidence[2].detail)).toBeAttached();
  await page.getByRole("button",{name:"Check business website"}).click();
  await expect(page.getByText(contact.value,{exact:true})).toBeVisible();
  await page.getByLabel("Peer Roofing",{exact:true}).check();
  await page.getByRole("button",{name:"Compare websites"}).click();
  await expect(page.getByText(report.pitch)).toBeVisible();
  await page.getByRole("button",{name:"Include in proposal"}).click();
  await expect(page.getByText("Comparison added to the draft.")).toBeVisible();
  expect(attached).toBe(true);
  await page.getByRole("button",{name:"Suppress across workspace"}).click();
  await expect(page.getByText(contact.value,{exact:true})).toHaveCount(0);
});

test("bulk screening shows dated evidence, audit reuse and an explicit credit ceiling before generation", async ({page})=>{
  const ids=["a","b","c"].map((_,i)=>"a0000000-0000-4000-8000-00000000000"+i);
  const names=["Acme","Brook","Cedar"];
  const candidates=ids.map((id,i)=>({id,name:names[i],score:null}));
  const observedAt="2026-12-02T09:00:00Z";
  const calls:{action:string;id:string;ids:string[];maxCredits:number}[]=[];
  const pageErrors:string[]=[];
  page.on("pageerror",e=>pageErrors.push(e.message));
  let batchId="";
  let credit=1;
  let generated=false;
  await page.route(origin+"/**", async route=>{
    const url=new URL(route.request().url()), path=url.pathname;
    if(path==="/bundle.js")return route.fulfill({contentType:"application/javascript",body:script});
    if(path==="/bundle.css")return route.fulfill({contentType:"text/css",body:css});
    if(path==="/dashboard/batches")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script src="/bundle.js"></script>'});
    const ok=(data:unknown)=>route.fulfill({json:{data}});
    if(path==="/api/workspace")return ok({workspace:{name:"Fixture agency",plan:"agency"},credits:{allowance:credit,extra:0},prospects:candidates,audits:[]});
    if(path!=="/api/workspace/batches")return ok({});
    if(route.request().method()==="POST"){
      const body=route.request().postDataJSON();
      calls.push(body);
      if(body.action==="start")batchId=body.id;
      if(body.action==="generate"){generated=true;credit--;}
      return ok({id:batchId,changed:true});
    }
    if(url.searchParams.get("view")==="candidates")return ok({candidates,hasNext:false});
    const rows=candidates.map((p,i)=>({
      id:"item-"+i,prospect_id:p.id,prospects:p,audit_id:i===1?"prior":null,
      website_audits:i===1?{status:"completed",updated_at:observedAt}:null,
      status:generated && i!==2?"queued":"review",enrichment:"idle",
      screen_score:i===0?70:null,screen_status:"done",screened_at:observedAt,
      screen_evidence:{source:["homepage","completed_audit","unknown"][i],url:"https://business.example.com/",observedAt,
        summary:["Two homepage opportunities","Evidence from the existing completed audit.","Public HTML unavailable"][i],findings:i===0?["No mobile viewport declaration in the page HTML (+25)."]:[]}
    }));
    return ok({cap:50,remainingScreens:250,screenAllowance:250,contactAllowance:60,batches:batchId?[{id:batchId,created_at:observedAt,cancelled:false}]:[],selected:batchId,items:batchId?rows:[]});
  });
  await page.goto(origin+"/dashboard/batches?prospect="+ids[0]);
  await expect(page.getByRole("checkbox",{name:/Acme/})).toBeChecked();
  expect(calls).toHaveLength(0);
  await page.getByRole("button",{name:"Select top matches on this page"}).click();
  await page.getByRole("button",{name:"Run preliminary checks"}).click();
  await expect(page.getByText("No mobile viewport declaration in the page HTML (+25).")).toBeVisible();
  expect(calls.map(c=>c.action)).toEqual(["start"]);
  expect(calls[0].maxCredits).toBe(0);
  const primary=page.getByRole("article",{name:"Acme review"});
  const reused=page.getByRole("article",{name:"Brook review"});
  const unavailable=page.getByRole("article",{name:"Cedar review"});
  await expect(primary.getByRole("link",{name:"Source page"})).toHaveAttribute("href","https://business.example.com/");
  await expect(primary.getByRole("link",{name:"Open full audit"})).toHaveCount(0);
  await expect(reused.getByText(/Existing full audit/)).toBeVisible();
  await expect(unavailable.getByText(/Homepage score unknown/)).toBeVisible();
  for(const item of [primary,reused,unavailable])await item.getByRole("checkbox").check();
  await expect(page.getByText(/Reduce the selection/)).toBeVisible();
  const generate=page.getByRole("button",{name:"Generate selected packages"});
  await expect(generate).toBeDisabled();
  await unavailable.getByRole("checkbox").uncheck();
  await expect(page.getByText("Up to 1 audit credit",{exact:true})).toBeVisible();
  await generate.click();
  await expect.poll(()=>calls.map(c=>c.action)).toEqual(["start","generate"]);
  expect(calls[1]).toMatchObject({maxCredits:1,ids:["item-0","item-1"]});
  expect(pageErrors).toEqual([]);
});

test("one Discover search returns active requests, local matches and ads with independent saving and fallback", async ({
  page,
}, testInfo) => {
  const bundle = await discoveryBundle(true);
  const checkedAt = "2026-12-14T04:00:00Z";
  const local = {
    id: "overture:dentist",
    name: "Oak Dental",
    source: "overture",
    industry: "Dentists",
    location: "12 High Street, Leeds",
    sourceUrl: "https://explore.overturemaps.org/?feature=places.place.oak",
    websiteStatus: "website",
    url: "https://www.oak.example.org/",
    socialUrl: null,
    priority: "review",
    checkedAt,
    pitchAngle: "Review online booking.",
    evidence: [
      {
        label: "Website",
        detail: "Business listing",
        url: "https://oak.example.org/",
        checkedAt,
      },
    ],
    saveToken: "signed-local",
  };
  const buyer = {
    id: "radar-id",
    buyer: "City Dental",
    title: "New booking website",
    service: "Website design",
    source: "uk-ft",
    sourceUrl: "https://www.find-tender.service.gov.uk/Notice/example",
    location: "Leeds",
    country: "GB",
    verifiedAt: checkedAt,
    deadline: "2027-02-20T00:00:00Z",
    evidence: "We require a website for our dental clinics.",
    budget_min: null,
    budget_max: null,
    budget_estimate: 14500,
    currency: "GBP",
    website: "https://city.example.org",
    saved: false,
    prospectId: null,
  };
  const placement = {
    platform: "google",
    headline: "Book dental care",
    copy: "Dental exams in Leeds",
    observedAt: checkedAt,
    adUrl: null,
    adUrlKind: null,
    landingUrl: null,
    sourceUrl: "https://www.google.com/search?q=dentists",
  };
  const ad = {
    ...placement,
    placements: [placement],
    id: "sponsored-oak",
    business: "Oak Dental",
    domain: "oak.example.org",
    saveToken: "signed-ad",
    landing: null,
  };
  const market = { industry: "Dentists", city: "Leeds", country: "GB" };
  let language: string | undefined;
  const queries: string[] = [];
  const writes: { path: string; body: unknown }[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let plan = "agency";
  let fail: "local" | "ads" | null = null;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(origin + "/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const ok = (data: unknown) => route.fulfill({ json: { data } });
    if (path === "/bundle.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: bundle.script,
      });
    if (path === "/bundle.css")
      return route.fulfill({ contentType: "text/css", body: bundle.css });
    if (path === "/dashboard/discover")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0}</style><div id="root"></div><script src="/bundle.js"></script>',
      });
    if (path === "/api/workspace")
      return ok({
        workspace: { plan, name: "Example Studio" },
        credits: { allowance: 3, extra: 0 },
        prospects: [],
        audits: [],
        preferences: {
          industries: ["Dentists"],
          countries: ["United Kingdom"],
          cities: ["Leeds"],
        },
      });
    if (path === "/api/workspace/discovery-hub")
      return ok({
        markets: [],
        wins: [],
        saved: [],
        matches: [],
        membership: {},
        storageReady: true,
        savedTotal: 0,
      });
    if (path === "/api/workspace/discovery-cities") return ok({ cities: [] });
    if (path === "/api/prospect-intelligence") return ok({});
    if (path === "/api/workspace/discover") {
      queries.push("local");
      expect(req.postDataJSON()).toEqual({ ...market, ...(language && {language}), radiusKm: 15 });
      await gate;
      if (fail === "local")
        return route.fulfill({
          status: 503,
          json: { error: "Directory offline." },
        });
      return ok({ results: [local], checkedAt, provider: "overture" });
    }
    if (path === "/api/radar/discover") {
      queries.push("buyers");
      expect(req.method()).toBe("GET");
      expect(Object.fromEntries(url.searchParams)).toEqual({...market, ...(language && {language})});
      return ok({ results: [buyer], total: 1 });
    }
    if (path === "/api/workspace/ad-opportunities/search") {
      queries.push("ads");
      expect(req.postDataJSON()).toEqual({
        niche: market.industry,
        ...(language && {language}),
        city: market.city,
        country: market.country,
        locationKind: "city",
      });
      if (fail === "ads")
        return route.fulfill({
          status: 503,
          json: { error: "Ad provider offline." },
        });
      return ok({
        location: "Leeds, GB",
        locationKind: "city",
        searchedAt: checkedAt,
        sources: [{ platform: "google", status: "ok" }],
        results: [ad],
      });
    }
    if (
      path === "/api/radar" ||
      path === "/api/workspace/ad-opportunities/save"
    ) {
      writes.push({ path, body: req.postDataJSON() });
      return ok({
        prospectId:
          path === "/api/radar" ? "buyer-prospect" : "advertiser-prospect",
      });
    }
    return route.fulfill({ status: 404 });
  });
  const find = page.getByRole("button", {
    name: "Find businesses",
    exact: true,
  });
  const filters = page.getByRole("group", { name: "Filter by lead source" });
  const radar = page.getByRole("checkbox", { name: "Active Buyer Radar" });
  const ads = page.getByRole("checkbox", { name: "Ad opportunities" });
  await page.goto(origin + "/dashboard/discover");
  await expect(radar).toBeChecked();
  await expect(ads).toBeChecked();
  await expect(page.getByText(/Uses up to 2 monthly searches/)).toBeVisible();
  expect(queries).toEqual([]);
  await find.click();
  await expect(page.getByText("City Dental", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Book dental care", { exact: true }).first(),
  ).toBeVisible();
  await expect(find).toHaveCount(0);
  release();
  await expect(find).toBeEnabled();
  expect(queries.slice().sort()).toEqual(["ads", "buyers", "local"]);
  expect(writes).toEqual([]);
  const localCard = page
    .locator(".dc-cards > article")
    .filter({ hasText: "Oak Dental" });
  await expect(localCard).toHaveCount(1);
  await expect(localCard).toContainText("Also found on this website domain");
  await expect(
    page.locator("summary").filter({ hasText: "Book dental care" }),
  ).toHaveCount(1);
  await expect(
    filters.getByRole("button", { name: /Active Buyer Radar/ }),
  ).toContainText("1");
  await expect(
    filters.getByRole("button", { name: /Ad opportunities/ }),
  ).toContainText("1");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("combined-results.png"),
    fullPage: true,
  });
  await page.getByText("City Dental", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: "View request" }),
  ).toHaveAttribute("href", buyer.sourceUrl);
  await page.getByRole("button", { name: "Add to prospects" }).click();
  await expect(
    page.getByRole("link", { name: "Open saved prospect" }),
  ).toHaveAttribute("href", "/dashboard/prospects/buyer-prospect");
  await filters.getByRole("button", { name: /Ad opportunities/ }).click();
  await expect(page.getByText("City Dental", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Watch this market" }),
  ).toHaveCount(0);
  await page.locator("summary").filter({ hasText: "Book dental care" }).click();
  await page.getByRole("button", { name: "Save prospect" }).click();
  await expect(
    page.getByRole("link", { name: "Open saved prospect" }),
  ).toHaveAttribute("href", "/dashboard/prospects/advertiser-prospect");
  expect(writes).toEqual([
    { path: "/api/radar", body: { action: "prospect", id: "radar-id" } },
    {
      path: "/api/workspace/ad-opportunities/save",
      body: { token: "signed-ad" },
    },
  ]);
  await filters.getByRole("button", { name: "All results" }).click();
  await localCard
    .locator("summary")
    .filter({ hasText: "Book dental care" })
    .click();
  await expect(
    localCard.getByRole("link", { name: "Open saved prospect" }),
  ).toBeVisible();
  expect(queries).toHaveLength(3);
  fail = "ads";
  await find.click();
  await expect(page.getByText(/Ad provider offline/)).toBeVisible();
  await expect(page.getByText("City Dental", { exact: true })).toBeVisible();
  await expect(localCard).toBeVisible();
  await expect(page.getByText("Book dental care", { exact: true })).toHaveCount(
    0,
  );
  fail = "local";
  await find.click();
  await expect(page.getByText(/Directory offline/)).toBeVisible();
  await expect(page.getByText("City Dental", { exact: true })).toBeVisible();
  await expect(
    page.locator("summary").filter({ hasText: "Book dental care" }),
  ).toBeVisible();
  await expect(localCard).toHaveCount(0);
  fail = null;
  const countryField = page.getByRole("combobox", {name:"Country", exact:true});
  await countryField.selectOption("BR");
  await expect(page.locator(".dc-finder p[aria-live]")).toContainText("Português · dentista");
  await page.getByRole("button",{name:"More options"}).click();
  const languageField = page.getByRole("combobox",{name:"Search language",exact:true});
  await expect(languageField).toHaveValue("");
  await languageField.selectOption("de");
  await expect(page.locator(".dc-finder p[aria-live]")).toContainText("Deutsch · Zahnarzt");
  await countryField.selectOption("GB");
  await page.getByRole("combobox",{name:"City",exact:true}).fill("Leeds");
  language = "de";
  queries.length = 0;
  await find.click();
  await expect(localCard).toBeVisible();
  await expect(find).toBeEnabled();
  expect(queries.slice().sort()).toEqual(["ads","buyers","local"]);
  language = undefined;
  await languageField.selectOption("");
  await page.getByRole("button",{name:"More options"}).click();
  await radar.uncheck();
  await ads.uncheck();
  queries.length = 0;
  await find.click();
  await expect(localCard).toBeVisible();
  await expect(filters).toHaveCount(0);
  expect(queries).toEqual(["local"]);
  plan = "free";
  await page.reload();
  await expect(ads).toBeDisabled();
  await expect(radar).toBeDisabled();
  await find.click();
  await expect(localCard).toBeVisible();
  expect(queries).toEqual(["local", "local"]);
  expect(errors).toEqual([]);
});

test("Discover shows sourced contacts and creates private pitches with or without a website", async ({
  page,
}) => {
  const checkedAt = "2026-12-13T12:00:00Z";
  const sourceUrl =
    "https://explore.overturemaps.org/?feature=places.place.example";
  const contacts = [
    ["email", "info@example.org"],
    ["phone", "+12025550101"],
    ["social", "https://wa.me/12025550101"],
  ].map(([kind, value]) => ({
    kind,
    value,
    observed_at: checkedAt,
    source_url: sourceUrl,
    verification: "Published in business listing",
  }));
  const businesses = ["Oak Dental", "Elm Dental"].map((name, i) => ({
    id: "overture:" + i,
    name,
    url: i ? "https://example.org/" : null,
    googleMaps: i
      ? {
          addedWebsite: true,
          sourceUrl: "https://maps.google.com/?cid=1234567",
          checkedAt,
        }
      : undefined,
    industry: "Dentists",
    location: "112 Main Street, Austin, TX",
    source: "overture",
    websiteStatus: i ? "website" : "not_listed",
    priority: "high",
    checkedAt,
    sourceUrl,
    socialUrl: null,
    pitchAngle: "Check how people request appointments.",
    contacts: i ? [] : contacts,
    evidence: [
      {
        label: i ? "Page title missing" : "No website listed",
        detail: "Review the listing.",
        url: sourceUrl,
        checkedAt,
      },
    ],
    saveToken: "fixture",
  }));
  const posts: { action: string; body: Record<string, unknown> }[] = [];
  const errors: string[] = [];
  let hasWebsite = false,
    checked = false,
    progress = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(origin + "/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { data } });
    if (path === "/bundle.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: script,
      });
    if (path === "/bundle.css")
      return route.fulfill({ contentType: "text/css", body: css });
    if (path.startsWith("/dashboard/"))
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0}</style><div id="root"></div><script src="/bundle.js"></script>',
      });
    if (path === "/api/radar/discover") return ok({ results: [], total: 0 });
    if (req.method() === "POST") {
      const action = path.split("/").pop()!,
        body = req.postDataJSON();
      posts.push({ action, body });
      if (action === "discover")
        return ok({
          results: businesses,
          checkedAt,
          provider: "overture",
          maps: { attempted: 2, matched: 1, failed: 0 },
        });
      if (action === "quick-pitch") {
        hasWebsite = !!body.website;
        return ok({
          id: body.id,
          proposalId: hasWebsite ? null : "new-site",
          auditId: hasWebsite ? "audit" : null,
        });
      }
      if (action === "save-opportunity") return ok({ prospectId: "elm" });
      if (path === "/api/research/elm") {
        checked = true;
        return ok({ count: 1 });
      }
      if (action === "prospect-update" || action === "drafts")
        return ok({ saved: true });
    }
    if (path === "/api/workspace")
      return ok({
        workspace: { name: "Studio", plan: "agency" },
        credits: { allowance: 1, extra: 0 },
        branding: { currency: "USD" },
        prospects: hasWebsite
          ? [
              {
                id: "oak",
                name: "Oak Dental",
                url: null,
                status: "Contacted",
                follow_up_at: "2020-01-01T12:00:00Z",
                created_at: checkedAt,
              },
              {
                id: "elm",
                name: "Elm Dental",
                url: businesses[1].url,
                status: "Qualified",
                follow_up_at: null,
                created_at: checkedAt,
              },
              {
                id: "ash",
                name: "Ash Dental",
                url: null,
                status: "Won",
                follow_up_at: "2020-01-01T12:00:00Z",
                created_at: checkedAt,
              },
            ]
          : [],
        audits: hasWebsite
          ? [
              {
                id: "audit",
                url: businesses[1].url,
                prospect_id: "elm",
                status: "completed",
                created_at: checkedAt,
              },
            ]
          : [],
        proposals: hasWebsite
          ? [
              {
                id: "new-site",
                prospect_id: "oak",
                title: "Website proposal",
                status: "draft",
                created_at: checkedAt,
              },
            ]
          : [],
        redesigns: [],
        preferences: {
          industries: ["Dentists"],
          cities: ["Austin"],
          countries: ["US"],
          averageProjectValue: 1200,
        },
      });
    if (path === "/api/workspace/discovery-hub")
      return ok({
        markets: [],
        saved: [],
        wins: [],
        matches: [],
        membership: checked
          ? { "overture:1": { prospectId: "elm", url: businesses[1].url } }
          : {},
        contacts: checked ? { elm: [contacts[1]] } : {},
        storageReady: true,
        savedTotal: 0,
      });
    if (path === "/api/prospect-intelligence") return ok({});
    if (path === "/api/workspace/discovery-cities") return ok({ cities: [] });
    if(path === "/api/workspace/leads"){
      const due=new URL(req.url()).searchParams.get("filter")==="due";
      const items = [{id:"oak",name:"Oak Dental",url:null,status:"Contacted",follow_up_at:"2020-01-01T12:00:00Z",proposal_id:"new-site"},
        ...due?[]:[{id:"elm",name:"Elm Dental",url:businesses[1].url,status:"Qualified"},{id:"ash",name:"Ash Dental",url:null,status:"Won"}]];
      return ok({items,total:items.length});
    }
    if (path === "/api/workspace/quick-pitches") {
      progress++;
      return ok([
        {
          id: "queued",
          prospect_id: "elm",
          proposal_id: progress > 1 ? "existing-site" : null,
          audit_id: "audit",
          prospects: { name: "Elm Dental" },
          website_audits: { status: progress > 1 ? "completed" : "running" },
        },
      ]);
    }
    if (path.startsWith("/api/workspace/proposals/"))
      return ok({
        proposal: {
          id: "proposal",
          title: "Website proposal",
          status: "draft",
          prospect_id: hasWebsite ? "elm" : "oak",
          price: 900,
          timeline: "3 weeks",
          currency: "USD",
          audit_id: hasWebsite ? "audit" : null,
          redesign_id: hasWebsite ? "concept" : null,
        },
        outreach: { id: "draft", body: "Hello dental team" },
        sections: [
          {
            key: "scope",
            enabled: true,
            title: "Project scope",
            body: "Design a homepage",
          },
        ],
        contacts,
        stage: "Pitch ready",
        events: [],
        findings: [],
        branding: { name: "Studio" },
      });
    return route.fulfill({ status: 404 });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const card = (name: string) =>
    page
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name }) });
  const search = async () => {
    await page.goto(origin + "/dashboard/discover");
    await button("Find businesses").click();
    await expect(page.getByRole("article")).toHaveCount(2);
  };
  await search();
  const oak = card("Oak Dental");
  await expect(oak.getByRole("link", { name: "Google Maps" })).toHaveAttribute(
    "href",
    /google\.com\/maps\/search.*Oak\+Dental/,
  );
  await expect(
    oak.getByRole("link", { name: "WhatsApp", exact: false }),
  ).toHaveAttribute("href", contacts[2].value);
  await expect(
    oak.getByRole("link", { name: "info@example.org" }),
  ).toHaveAttribute("href", "mailto:info@example.org");
  await expect(
    oak.getByRole("link", { name: "Contact source" }).first(),
  ).toHaveAttribute("href", sourceUrl);
  await page.getByLabel("Filter by contact").selectOption("whatsapp");
  await expect(page.getByRole("article")).toHaveCount(1);
  await button("Clear all filters").click();
  await page.getByLabel("Select all shown", { exact: false }).check();
  await expect(button("Save selected (2)")).toBeEnabled();
  await page.getByLabel("Select all shown", { exact: false }).uncheck();
  await oak.getByRole("button", { name: "Create pitch" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("0 credits");
  await expect(dialog.getByLabel("Service")).toHaveValue(
    "New website development",
  );
  await expect(dialog.getByLabel("Project price (USD)")).toHaveValue("1200");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(posts.map((p) => p.action)).toEqual(["discover"]);
  await oak.getByRole("button", { name: "Create pitch" }).click();
  await dialog.getByLabel("Project price (USD)").fill("900");
  await dialog.getByLabel("Delivery timeline").fill("3 weeks");
  await button("Generate private pitch").click();
  await expect(dialog).toBeVisible();
  expect(posts.map((p) => p.action)).toEqual(["discover"]);
  await dialog.getByLabel(/I checked for an existing website/).check();
  await button("Generate private pitch").click();
  await expect(page.getByRole("dialog",{name:"Review pitch"})).toBeVisible();
  await expect(page).toHaveURL(/dashboard\/discover$/);
  expect(posts[1]).toMatchObject({
    action: "quick-pitch",
    body: {
      website: null,
      maxCredits: 0,
      confirmedNewSite: true,
      opportunity: { id: businesses[0].id },
      options: {
        price: 900,
        template: "New website development",
        timeline: "3 weeks",
      },
    },
  });
  await expect(
    page.getByRole("navigation", { name: "Pitch sections" }).getByRole("link"),
  ).toHaveCount(0);
  await button("Outreach").click();
  await expect(page.getByLabel("Private outreach draft")).toHaveValue(
    "Hello dental team",
  );
  await button("Deal & follow-up").click();
  await page.getByLabel("Pipeline stage").selectOption("Contacted");
  await page.getByLabel("Follow-up date").fill("2027-02-03");
  await button("Update deal").click();
  await expect(
    page.getByText("Deal updated and follow-up scheduled."),
  ).toBeVisible();
  expect(posts.at(-1)).toMatchObject({
    action: "prospect-update",
    body: {
      id: "oak",
      status: "Contacted",
      follow_up_at: "2027-02-03T12:00:00.000Z",
    },
  });
  await search();
  const elm = card("Elm Dental");
  await expect(
    page.getByText("Google Maps matched 1 of 2 checked"),
  ).toBeVisible();
  await expect(elm.getByText("Website from Google Maps")).toBeVisible();
  await expect(
    elm.getByRole("link", { name: "Google Maps match" }),
  ).toHaveAttribute("href", "https://maps.google.com/?cid=1234567");
  await expect(
    elm.getByRole("link", { name: "Visit website" }),
  ).toHaveAttribute("href", "https://example.org/");
  await page.getByRole("checkbox",{name:/Check contacts on save/}).uncheck();
  await elm
    .getByRole("button", { name: /Save & check website contacts/ })
    .click();
  await expect(
    elm.getByRole("link", { name: "+12025550101", exact: true }),
  ).toBeVisible();
  await elm.getByRole("button", { name: "Create pitch" }).click();
  await expect(dialog.getByLabel("Service")).toHaveValue("SEO services");
  await expect(dialog).toContainText("Up to 1 audit credit");
  await button("Generate private pitch").click();
  await expect(page.getByText(/Audit running/)).toBeVisible();
  await expect(page.getByRole("dialog",{name:"Review pitch"})).toBeVisible({timeout:12000});
  await expect(page).toHaveURL(/dashboard\/discover$/);
  await expect(
    page.getByRole("link", { name: "Redesign ↗", exact: true }),
  ).toHaveAttribute("href", "/dashboard/redesigns/concept");
  expect(posts.at(-1)).toMatchObject({
    action: "quick-pitch",
    body: { maxCredits: 1, prospectId: "elm", website: businesses[1].url },
  });
  await page.goto(origin + "/dashboard/prospects");
  await button("Follow-ups due").click();
  await expect(page.getByRole("link", { name: "Follow up" })).toHaveAttribute(
    "href", "/dashboard/prospects/oak#follow-up",
  );
  await expect(page.getByText("Elm Dental")).toHaveCount(0);
  await expect(page.getByText("Ash Dental")).toHaveCount(0);
  await button("All leads").click();
  await page
    .getByRole("row")
    .filter({ hasText: "Elm Dental" })
    .getByRole("button", { name: "Create pitch" })
    .click();
  await expect(dialog).toContainText("0 credits · Reuse audit");
  await button("Cancel").click();
  expect(posts.map((p) => p.action)).toEqual([
    "discover",
    "quick-pitch",
    "prospect-update",
    "discover",
    "save-opportunity",
    "elm",
    "quick-pitch",
  ]);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test("Leads saves and enriches once, then keeps pipeline filters through review and follow-up",async({page},testInfo)=>{
  const errors:string[]=[];
  page.on("pageerror",err=>errors.push(err.message));
  const checkedAt="2026-12-14T08:00:00Z", url="https://example.org/";
  const lead={id:"elm",url,name:"Elm Dental",industry:"Dentists",location:"Austin, TX",status:"Qualified",score:86,tags:[],analyzed_at:checkedAt,created_at:checkedAt};
  const item={...lead,id:"overture:elm",websiteStatus:"website",source:"overture",checkedAt,priority:"high",pitchAngle:"Improve the appointment flow.",sourceUrl:url,evidence:[{label:"Directory record",detail:"Dentist in Austin",url,checkedAt}],saveToken:"fixture"};
  const contact={id:"c1",kind:"email",value:"info@example.org",source_url:url,observed_at:checkedAt,verification:"Public business email"};
  const proposal={id:"p1",title:"Elm Dental website redesign",status:"draft",prospect_id:"elm",audit_id:"a1",currency:"USD",created_at:checkedAt};
  let saved=false,checked=false;
  const posts:string[]=[];
  await page.route(origin+"/**",async route=>{
    const request=route.request(),{pathname:path,searchParams}=new URL(request.url());
    const ok=(data:unknown)=>route.fulfill({json:{data}});
    if(path==="/bundle.js")return route.fulfill({contentType:"application/javascript",body:script});
    if(path==="/bundle.css")return route.fulfill({contentType:"text/css",body:css});
    if(path==="/dashboard/leads")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>body{margin:0}</style><div id="root"></div><script src="/bundle.js"></script>'});
    if(path==="/api/workspace")return ok({workspace:{name:"Fixture agency",plan:"agency"},prospects:saved?[lead]:[],proposals:[],audits:[],events:[],monitoring:[],credits:{allowance:5,extra:0},metrics:{prospects:saved?1:0},preferences:{industries:["Dentists"],cities:["Austin"],countries:["US"]}});
    if(path==="/api/workspace/discovery-hub")return ok({markets:[],saved:saved?[{...item,prospectId:lead.id}]:[],savedTotal:saved?1:0,wins:[],matches:[],membership:saved?{[item.id]:{prospectId:lead.id,url}}:{},contacts:checked?{elm:[contact]}:{},storageReady:true});
    if(path==="/api/radar/discover")return ok({results:[],total:0});
    if(path==="/api/workspace/discovery-cities")return ok({cities:[]});
    if(request.method()==="POST"){
      posts.push(path);
      if(path==="/api/workspace/discover")return ok({results:[item],provider:"overture",checkedAt});
      if(path==="/api/workspace/save-opportunity"){saved=true;return ok({prospectId:"elm"});}
      if(path==="/api/research/elm"){
        expect(request.postDataJSON()).toEqual({action:"enrich",reuseRecent:true});
        checked=true; return ok({count:1});
      }
      if(path==="/api/workspace/prospect-update"){
        expect(request.postDataJSON()).toEqual({id:lead.id,status:"Replied"});
        lead.status="Replied";return ok({id:lead.id});
      }
      throw new Error("Unexpected mutation "+path);
    }
    if(path==="/api/prospect-intelligence")return ok({});
    if(path==="/api/workspace/leads"){
      const items=[{...lead,proposal_id:proposal.id,contacts:1,proposal_status:"draft",engagement:"viewed"}];
      return ok({items,total:1});
    }
    if(path==="/api/research/elm"&&searchParams.has("comparison"))
      return ok({report:{sites:[lead,{id:"oak",name:"Oak Dental"}],weaknesses:["Fewer booking options."],recommendations:[]}});
    if(path==="/api/research/elm")return ok({prospect:lead,source:"Overture",contacts:[contact],scores:[{label:"Opportunity",value:86,reason:"Audit completed"}],technologies:[],observedAt:checkedAt,radar:[],findings:[],audits:[],designs:[],proposals:[proposal],drafts:[],notes:[],reports:[]});
    if(path==="/api/research")return ok({items:[]});
    if(path==="/api/workspace/proposals/p1")return ok({proposal,events:[],sections:[],findings:[],contacts:[contact],stage:lead.status,branding:{name:"Studio"},outreach:{id:"draft",body:"Hello Elm Dental"}});
    return route.fulfill({status:404});
  });
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const capture=async(name:string)=>{
    const file=testInfo.outputPath(name+".png");
    await page.screenshot({path:file,scale:"css"});
    await testInfo.attach(name,{path:file,contentType:"image/png"});
  };
  await page.goto(origin+"/dashboard/leads");
  await expect(button("Find businesses")).toBeVisible();
  await capture("leads");
  await button("Find businesses").click();
  await button("Elm Dental").click();
  const preview=page.getByRole("dialog",{name:"Business details"});
  await expect(preview.getByRole("link",{name:"Visit website"})).toHaveAttribute("href",url);
  expect(posts).toEqual(["/api/workspace/discover"]);
  await preview.getByRole("button",{name:"Save lead: Elm Dental"}).click();
  await expect(page.getByRole("dialog",{name:"Lead details"}).getByLabel("Pipeline stage")).toBeVisible();
  await button("Close lead panel").click();
  await expect(page.getByRole("link",{name:"info@example.org"})).toBeVisible();
  await button("Pipeline").click();
  await button("High potential").click();
  await page.getByLabel("Search leads").fill("Elm");
  await page.waitForResponse(response=>response.url().includes("/workspace/leads?q=Elm&filter=high"));
  await expect(page.getByRole("link",{name:"Review pitch"})).toBeVisible();
  await capture("pipeline");
  await page.getByRole("link",{name:/Elm Dental/}).click();
  const panel=page.getByRole("dialog",{name:"Lead details"});
  await expect(panel.getByLabel("Pipeline stage")).toHaveValue("Qualified");
  await expect(panel.getByRole("link",{name:/Google Maps/})).toBeVisible();
  await capture("lead");
  await button("Contacts (1)").click();
  await expect(panel.getByRole("link",{name:"info@example.org"})).toBeVisible();
  await button("Analysis").click();
  await expect(panel.getByText(/Fewer booking options/)).toBeVisible();
  await panel.getByRole("link",{name:"Open pitch"}).click();
  await button("Outreach").click();
  await expect(page.getByLabel("Private outreach draft")).toHaveValue("Hello Elm Dental");
  await button("Back to previous step").click();
  await button("Overview").click();
  await button("Mark replied").click();
  await expect(panel.getByLabel("Pipeline stage")).toHaveValue("Replied");
  await expect.poll(()=>panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(button("High potential")).toHaveAttribute("aria-pressed","true");
  await expect(page.getByLabel("Search leads")).toHaveValue("Elm");
  await expect(page.getByText("Replied",{exact:true}).filter({visible:true})).toBeVisible();
  await button("Discover").click();
  await expect(page.getByRole("article")).toContainText("Elm Dental");
  expect(posts).toEqual(["/api/workspace/discover","/api/workspace/save-opportunity","/api/research/elm","/api/workspace/prospect-update"]);
  expect(errors).toEqual([]);
});

test("Discover fills a missing site and phone from Maps without changing an older shortlist until saved", async ({
  page,
}) => {
  const originUrl =
    "https://explore.overturemaps.org/?feature=places.place.6745784f";
  const checkedAt = "2026-12-13T09:00:00.000Z";
  const item = {
    id: "overture:6745784f",
    source: "overture",
    sourceUrl: originUrl,
    saveToken: "signed-fixture",
    checkedAt,
    market: {
      city: "New York",
      industry: "Roofing",
      country: "US",
      radiusKm: 10,
    },
    coordinates: { latitude: 40.7203, longitude: -74.0003 },
    name: "Manhattan Roofing",
    location: "447 broadway, Floor 2nd, New York, US-NY",
    industry: "Roofing",
    priority: "medium",
    websiteStatus: "not_listed",
    url: null,
    socialUrl: null,
    reviewCount: null,
    rating: null,
    pitchAngle: "Propose a new site.",
    evidence: [
      {
        label: "No website listed",
        detail: "Website missing from the source record.",
        url: originUrl,
        checkedAt,
      },
    ],
  };
  const saved = { ...item, prospectId: "roofer" };
  const site = "https://manhattanroofs.com/";
  const mapsUrl = "https://maps.google.com/?cid=12345";
  const enriched = {
    ...item,
    url: site,
    websiteStatus: "website",
    googleMaps: { sourceUrl: mapsUrl, addedWebsite: true, checkedAt },
    contacts: [
      {
        kind: "phone",
        value: "+12125550102",
        source_url: mapsUrl,
        observed_at: checkedAt,
        verification: "Published on Google Maps via DataForSEO",
      },
    ],
  };
  const calls: string[] = [];
  let confirmed = false;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(origin + "/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const ok = (data: unknown) => route.fulfill({ json: { data } });
    if (path === "/bundle.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: script,
      });
    if (path === "/bundle.css")
      return route.fulfill({ contentType: "text/css", body: css });
    if (path === "/dashboard/discover")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"><style>*{box-sizing:border-box}body{margin:0}</style><div id="root"></div><script src="/bundle.js"></script>',
      });
    if (path === "/api/radar/discover") return ok({ results: [], total: 0 });
    if (req.method() === "POST") {
      const action = path.split("/").pop()!;
      calls.push(action);
      if (action === "discover")
        return ok({
          results: [confirmed ? item : enriched],
          checkedAt,
          provider: "overture",
          maps: { attempted: 1, matched: confirmed ? 0 : 1, failed: 0 },
        });
      if (action === "find-lead-website") {
        expect(req.postDataJSON().opportunity).toMatchObject({
          id: item.id,
          url: null,
          saveToken: item.saveToken,
        });
        return ok({
          provider: "dataforseo",
          suggestion: {
            name: item.name,
            location: "447 Broadway 2nd FL #264, New York, NY",
            website: site,
            sourceUrl: "https://maps.google.com/?cid=1",
            phoneConflict: true,
          },
        });
      }
      if(action==="roofer")return ok({count:0});
      if (action === "save-lead-website") {
        expect(req.postDataJSON()).toEqual({
          prospectId: "roofer",
          url: "manhattanroofs.com",
        });
        confirmed = true;
        return ok({ prospectId: "roofer", website: site });
      }
    }
    if (path === "/api/workspace")
      return ok({
        workspace: { name: "Studio", plan: "agency" },
        prospects: [],
        audits: [],
        proposals: [],
        branding: { currency: "USD" },
        credits: { allowance: 1, extra: 0 },
        preferences: {
          industries: ["Roofing"],
          cities: ["New York"],
          countries: ["US"],
        },
      });
    if (path === "/api/workspace/discovery-hub")
      return ok({
        markets: [],
        saved: [saved],
        savedTotal: 1,
        matches: [],
        wins: [],
        storageReady: true,
        membership: {
          [item.id]: { prospectId: "roofer", url: confirmed ? site : null },
        },
      });
    if (path === "/api/prospect-intelligence") return ok({});
    if (path === "/api/workspace/discovery-cities") return ok({ cities: [] });
    return route.fulfill({ status: 404 });
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const lead = page.getByRole("article");
  await page.goto(origin + "/dashboard/discover");
  await button("Find businesses").click();
  await expect(lead).toContainText("Website from Google Maps");
  await expect(
    lead.getByRole("link", { name: "Visit website" }),
  ).toHaveAttribute("href", site);
  await expect(
    lead.getByRole("link", { name: "Google Maps source" }),
  ).toHaveAttribute("href", mapsUrl);
  await expect(
    lead.getByRole("link", { name: "+12125550102" }),
  ).toHaveAttribute("href", "tel:+12125550102");
  await expect(
    lead.getByRole("button", { name: /Update saved lead/ }),
  ).toBeEnabled();
  await page.getByLabel("Filter by contact").selectOption("phone");
  await expect(lead).toContainText(item.name);
  expect(calls).toEqual(["discover"]);
  await page.reload();
  await button("Saved").click();
  await expect(lead).toContainText("Website unverified");
  await expect(lead).toContainText("Review first");
  await expect(lead).not.toContainText("New website development");
  await expect(
    lead.getByRole("link", { name: "Search the web" }),
  ).toHaveAttribute("href", /Manhattan\+Roofing.*447\+broadway/);
  await lead.getByText("Find or add website").click();
  await button("Check another directory · 1 search").click();
  await expect(lead).toContainText("phone numbers differ");
  const field = lead.getByLabel("Business website");
  await expect(field).toHaveValue(site);
  expect(calls).toEqual(["discover", "find-lead-website"]);
  await field.fill("manhattanroofs.com");
  await button("Save website").click();
  await expect(
    lead.getByRole("link", { name: /Visit manhattanroofs/ }),
  ).toHaveAttribute("href", site);
  await page.reload();
  await button("Saved").click();
  await expect(lead).toContainText("Website available");
  await expect(lead).not.toContainText("No website listed");
  await expect(
    lead.getByRole("button", { name: /Check website contacts/ }),
  ).toBeEnabled();
  await expect(lead.getByRole("link", { name: /Review audit/ })).toBeVisible();
  await button("Discover").click();
  await button("Find businesses").click();
  await expect(button("Website unverified")).toContainText("0");
  await expect(button("Website available")).toContainText("1");
  await button("Website available").click();
  await expect(lead).toContainText(item.name);
  await button("Create pitch").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(site);
  await expect(dialog).toContainText("Up to 1 audit credit");
  await expect(dialog.getByLabel("Service")).not.toHaveValue(
    "New website development",
  );
  await button("Cancel").click();
  expect(calls).toEqual([
    "discover",
    "find-lead-website",
    "save-lead-website",
    "roofer",
    "discover",
  ]);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

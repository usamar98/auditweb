import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const origin = "http://video.localhost";
let html: string;
test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
      import { createRoot } from "react-dom/client";
      import { PitchVideos } from "./components/workspace/pitch-videos";
      createRoot(document.getElementById("root")).render(<PitchVideos initial="audit"/>);`,
    },
    bundle: true,
    minify: true,
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "video-fixtures",
        setup(b) {
          b.onResolve(
            { filter: /^(?:next\/link|\.\/shell|\.\/render-pitch-video)$/ },
            ({ path }) => ({ path, namespace: "fixtures" }),
          );
          b.onLoad({ filter: /.*/, namespace: "fixtures" }, ({ path }) => ({
            loader: "tsx",
            resolveDir: process.cwd(),
            contents: {
              "next/link": "export default props=><a {...props}/>;",
              "./shell":
                'export const useWorkspace=()=>({data:{audits:[{id:"audit",status:"completed",url:"https://fixture.test",created_at:"2026-01-01"}],prospects:[]}});',
              "./render-pitch-video":
                'export const renderPitchVideo=async(story,url,narration)=>{ document.body.dataset.renders=String(Number(document.body.dataset.renders||0)+1);return new Blob([await narration.text()," webm-content"],{type:"video/webm"});};',
            }[path],
          }));
        },
      },
    ],
  });
  html =
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script>' +
    bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script") +
    "</script>";
});

test("the editor retries the same recording without another render, reservation, or narration", async ({
  page,
}) => {
  const puts: { url: string; body: string }[] = [],
    actions: string[] = [];
  let expired = false;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(origin + "/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const ok = (data: unknown) => route.fulfill({ json: { data } });
    if (url.pathname === "/")
      return route.fulfill({ contentType: "text/html", body: html });
    const project = {
      story: { business: "Fixture", agency: "Studio", script: "Audit script" },
      screenshot: "fixture.png",
      limit: 10,
      used: 1,
      url: null,
      voice: true,
    };
    if (request.method() === "GET") return ok(project);
    if (request.method() === "PUT") {
      puts.push({
        url: url.search,
        body: request.postDataBuffer()!.toString(),
      });
      if (expired)
        return route.fulfill({
          status: 410,
          json: { error: "The render reservation expired." },
        });
      if (puts.length < 4)
        return route.fulfill({
          status: 503,
          json: { error: "Temporary storage error." },
        });
      return ok({ saved: true });
    }
    const { action, ticket } = request.postDataJSON();
    actions.push(action);
    if (action === "reserve")
      return ok({
        ...project,
        cached: false,
        ticket: expired ? "second" : "first",
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      });
    if (action === "voice")
      return route.fulfill({
        contentType: "audio/mpeg",
        body: "narration for " + ticket,
      });
    if (action === "abandon") return ok({ cancelled: true });
    throw new Error("Unexpected action " + action);
  });
  await page.goto(origin + "/");
  await page.getByLabel(/Add AI-generated narration/).check();
  await page.getByRole("button", { name: "Prepare video" }).click();
  await expect(
    page.getByRole("button", { name: "Retry upload" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download recording" }),
  ).toBeVisible();
  expect(puts).toHaveLength(3);
  await page.getByRole("button", { name: "Retry upload" }).click();
  await expect(page.getByRole("status")).toHaveText(/Video ready/);
  expect(puts).toEqual(
    Array(4).fill({
      url: "?id=audit&ticket=first",
      body: "narration for first webm-content",
    }),
  );
  expect(actions).toEqual(["reserve", "voice"]);
  expect(await page.locator("body").getAttribute("data-renders")).toBe("1");

  expired = true;
  await page.getByRole("button", { name: "Prepare video" }).click();
  await expect(page.getByRole("alert")).toHaveText(/expired/);
  await expect(page.getByRole("button", { name: "Retry upload" })).toHaveCount(
    0,
  );
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download recording" }).click();
  expect((await downloaded).suggestedFilename()).toBe("proposal-pitch.webm");
  await page.getByRole("button", { name: "Discard recording" }).click();
  await expect(
    page.getByRole("button", { name: "Prepare video" }),
  ).toBeVisible();
  expect(actions).toEqual(["reserve", "voice", "reserve", "voice", "abandon"]);
  expect(errors).toEqual([]);
});

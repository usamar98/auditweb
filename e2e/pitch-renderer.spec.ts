import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import type { renderPitchVideo } from "../components/workspace/render-pitch-video";
const origin = "http://video.localhost";
let bundle: string;
test.beforeAll(async () => {
  bundle = (
    await build({
      stdin: {
        contents:
          'import {renderPitchVideo} from "./components/workspace/render-pitch-video";window.renderPitchVideo=renderPitchVideo;',
        resolveDir: process.cwd(),
      },
      bundle: true,
      write: false,
    })
  ).outputFiles[0].text;
});
test("a real narrated browser recording is playable, bounded, and can be cancelled", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "A real forty-second encode is exercised once.",
  );
  await page.route(origin + "/studio", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<h1>Roofing audit fixture</h1><button>Render</button>",
    }),
  );
  await page.goto(origin + "/studio");
  const screenshot = await page.screenshot();
  await page.route(origin + "/source.png", (r) =>
    r.fulfill({ contentType: "image/png", body: screenshot }),
  );
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    const run = (
      window as unknown as { renderPitchVideo: typeof renderPitchVideo }
    ).renderPitchVideo;
    const s = {
      business: "Fixture Roofing",
      agency: "Fixture Studio",
      headline: "Roofing estimate",
      description: "Request an estimate",
      color: "#119943",
      cta: "Get in touch",
      services: ["Roof repair"],
      finding: "Missing form labels",
      evidence: "Two unlabeled fields",
      improvement: "Label both inputs",
      nextStep: "Review the proposed scope",
      script: "Fixture narration",
    };
    const wav = new ArrayBuffer(44 + 8000 * 2),
      view = new DataView(wav);
    const ascii = (offset: number, s: string) =>
      [...s].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
    ascii(0, "RIFF");
    view.setUint32(4, wav.byteLength - 8, true);
    ascii(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    ascii(36, "data");
    view.setUint32(40, 16000, true);
    document.querySelector("button")!.addEventListener("click", async () => {
      try {
        let max = 0;
        const clip = await run(
          s,
          "/source.png",
          new Blob([wav], { type: "audio/wav" }),
          (p) => {
            max = Math.max(p, max);
          },
          new AbortController().signal,
        );
        const video = document.createElement("video");
        video.muted = true;
        video.preload = "auto";
        const metadata = new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error("Invalid WebM"));
        });
        const href = URL.createObjectURL(clip);
        video.src = href;
        await metadata;
        if (!Number.isFinite(video.duration)) {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(
              () => reject(new Error("Duration unavailable")),
              5000,
            );
            video.onseeked = () => {
              clearTimeout(timer);
              resolve();
            };
            video.currentTime = 1e7;
          });
        }
        const duration = video.duration;
        const magic = [
          ...new Uint8Array(await clip.slice(0, 4).arrayBuffer()),
        ].join(",");
        const result = {
          width: video.videoWidth,
          height: video.videoHeight,
          duration,
          size: clip.size,
          magic,
          progress: max,
          cancelled: false,
        };
        URL.revokeObjectURL(href);
        const abort = new AbortController();
        setTimeout(() => abort.abort(), 250);
        try {
          await run(s, "/source.png", null, () => {}, abort.signal);
        } catch (err) {
          result.cancelled =
            err instanceof DOMException && err.name === "AbortError";
        }
        document.title = JSON.stringify(result);
      } catch (error) {
        document.title = JSON.stringify({ error: String(error) });
      }
    });
  });
  await page.getByRole("button", { name: "Render" }).click();
  await page.waitForFunction(
    () => document.title.startsWith("{"),
    {},
    { timeout: 65000 },
  );
  const result = JSON.parse(await page.title());
  expect(result).toMatchObject({
    width: 960,
    height: 540,
    progress: 100,
    magic: "26,69,223,163",
    cancelled: true,
  });
  expect(result.duration).toBeGreaterThan(37);
  expect(result.duration).toBeLessThan(45);
  expect(result.size).toBeGreaterThan(20000);
  expect(result.size).toBeLessThanOrEqual(3.6 * 1024 * 1024);
});

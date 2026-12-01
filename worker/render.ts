import { chromium } from "playwright";
import type { CaptureInput } from "./capture";
import { validatePublicUrl } from "../lib/intelligence/network";
export async function render(input: CaptureInput) {
  const target = validatePublicUrl(input.url).href;
  const browser = await chromium.launch({
    chromiumSandbox: true,
    timeout: 10000,
    executablePath: process.env.CAPTURE_CHROMIUM_PATH || undefined,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "/tmp",
      TMPDIR: process.env.TMPDIR ?? "/tmp",
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    },
    args: [
      "--disable-background-networking",
      "--disable-quic",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--proxy-server=http://127.0.0.1:9",
      "--proxy-bypass-list=<-loopback>",
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
  });
  const deadline = setTimeout(
    () => void browser.close().catch(() => {}),
    15000,
  );
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    const assets = new Map(input.assets.map((a) => [a.url, a]));
    const csp =
      "default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self'";
    let navigated = false;
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      if (req.method() !== "GET") return route.abort();
      if (!navigated && req.isNavigationRequest() && req.url() === target) {
        navigated = true;
        return route.fulfill({
          status: 200,
          contentType: "text/html; charset=UTF-8",
          headers: {
            "Content-Security-Policy": csp,
            "Referrer-Policy": "no-referrer",
          },
          body: input.html,
        });
      }
      const asset = assets.get(req.url());
      if (
        !asset ||
        req.isNavigationRequest() ||
        !["stylesheet", "image", "font"].includes(req.resourceType())
      )
        return route.abort();
      return route.fulfill({
        status: 200,
        contentType: asset.type,
        headers: { "X-Content-Type-Options": "nosniff" },
        body: Buffer.from(asset.data, "base64"),
      });
    });
    const page = await ctx.newPage();
    await page.goto(target, { timeout: 9000, waitUntil: "load" });
    const rendered = await page.evaluate(() => {
      const width = window.innerWidth;
      const visiblePrimaryAction = Array.from(
        document.querySelectorAll<HTMLElement>("a,button,input[type=submit]"),
      ).some((el) => {
        const box = el.getBoundingClientRect(),
          style = window.getComputedStyle(el);
        return (
          box.width > 0 &&
          box.height > 0 &&
          box.bottom > 0 &&
          box.top < window.innerHeight &&
          box.right > 0 &&
          box.left < width &&
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          /\b(quote|book|schedule|contact|call|order|buy|reserve)\b/i.test(
            el.innerText +
              " " +
              (el.getAttribute("aria-label") ?? "") +
              " " +
              (el.getAttribute("value") ?? ""),
          )
        );
      });
      return {
        width,
        horizontalOverflow: document.documentElement.scrollWidth > width + 2,
        visiblePrimaryAction,
      };
    });
    const jpeg = await page.screenshot({
      type: "jpeg",
      quality: 75,
      timeout: 3500,
      animations: "disabled",
    });
    return { screenshot: jpeg.toString("base64"), rendered };
  } finally {
    clearTimeout(deadline);
    await browser.close();
  }
}

import { load } from "cheerio";
import { z } from "zod";
import { safeFetch, type SafeOptions } from "../lib/intelligence/network";

export const captureInput = z.object({
  url: z.string().url().max(2048),
  html: z.string().max(1_500_000),
  assets: z
    .array(
      z.object({
        url: z.string().url().max(2048),
        type: z.enum([
          "text/css",
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
          "image/avif",
          "font/woff2",
          "font/woff",
        ]),
        data: z.string().max(410_000),
      }),
    )
    .max(16),
});
export type CaptureInput = z.infer<typeof captureInput>;
const rendered = z.object({
  width: z.number().int().min(300).max(2000),
  horizontalOverflow: z.boolean(),
  visiblePrimaryAction: z.boolean(),
});
export const captureOutput = z.object({
  screenshot: z.string().min(10).max(1_398_104),
  rendered,
});
export async function prepareCapture(
  url: string,
  html: string,
  options: SafeOptions,
) {
  const $ = load(html);
  const pending = new Set<string>();
  const examined = new Set<string>();
  const assets: CaptureInput["assets"] = [];
  let size = 0;
  function enqueue(value: string | undefined, base = url) {
    if (!value || value.length > 2048) return;
    try {
      const u = new URL(value, base);
      if (
        u.origin === new URL(url).origin &&
        !examined.has(u.href) &&
        pending.size < 32
      )
        pending.add(u.href);
    } catch {
      /* Skip malformed references. */
    }
  }
  $('link[rel~="stylesheet"],img[src]')
    .slice(0, 24)
    .each((_, el) => enqueue($(el).attr("href") ?? $(el).attr("src")));
  const budget = AbortSignal.timeout(12000);
  const signal = options.signal
    ? AbortSignal.any([options.signal, budget])
    : budget;
  while (
    pending.size &&
    examined.size < 16 &&
    size < 1_500_000 &&
    !signal.aborted
  ) {
    const batch = [...pending].slice(0, Math.min(3, 16 - examined.size));
    for (const u of batch) {
      pending.delete(u);
      examined.add(u);
    }
    await Promise.all(
      batch.map(async (original) => {
        try {
          const r = await safeFetch(original, {
            ...options,
            signal,
            timeout: 3500,
            bytes: 300_000,
            redirects: 0,
          });
          const type = captureInput.shape.assets.element.shape.type.safeParse(
            r.type,
          );
          if (
            r.status !== 200 ||
            !type.success ||
            size + r.bytes.length > 1_500_000
          )
            return;
          size += r.bytes.length;
          assets.push({
            url: original,
            type: type.data,
            data: r.bytes.toString("base64"),
          });
          if (type.data === "text/css")
            for (const match of r.bytes
              .toString("utf8")
              .matchAll(/url\(\s*["']?([^)"'\s]+)["']?\s*\)/gi))
              enqueue(match[1], r.url);
        } catch {
          /* Unavailable assets are omitted from the static preview. */
        }
      }),
    );
  }
  $(
    "script,iframe,object,embed,base,meta[http-equiv],link[rel=preload],link[rel=prefetch]",
  ).remove();
  $("*").each((_, el) => {
    if (!("attribs" in el)) return;
    for (const name of Object.keys(el.attribs)) {
      if (
        /^on/i.test(name) ||
        ["srcdoc", "action", "formaction", "ping", "nonce"].includes(
          name.toLowerCase(),
        )
      )
        $(el).removeAttr(name);
    }
  });
  return { url, html: $.html(), assets };
}
export async function capturePage(
  url: string,
  html: string,
  options: SafeOptions,
) {
  const endpoint = process.env.BROWSER_CAPTURE_URL;
  if (!endpoint || !process.env.BROWSER_CAPTURE_TOKEN)
    throw new Error("Browser capture is not configured.");
  const replay = await prepareCapture(url, html, options);
  const r = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.any([
      AbortSignal.timeout(20000),
      ...(options.signal ? [options.signal] : []),
    ]),
    headers: {
      Authorization: "Bearer " + process.env.BROWSER_CAPTURE_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(replay),
  });
  if (!r.ok) throw new Error("The browser capture service is unavailable.");
  return captureOutput.parse(await r.json());
}

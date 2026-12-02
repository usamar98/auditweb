import { randomBytes } from "node:crypto";

// Give the Google renderer its own document policy. The rest of the app keeps
// its existing CSP and does not execute map-provider scripts.
export const dynamic = "force-dynamic";
export function GET() {
  const nonce = randomBytes(18).toString("base64");
  const policy = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval' https://maps.googleapis.com https://maps.gstatic.com blob:`,
    `style-src 'nonce-${nonce}' https://fonts.googleapis.com`,
    "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com",
    "connect-src 'self' https://*.googleapis.com https://*.gstatic.com https://*.google.com data: blob:",
    "font-src https://fonts.gstatic.com",
    "worker-src blob:",
    "frame-src https://*.google.com",
    "frame-ancestors 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return new Response(
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Austin opportunity map</title>
<style nonce="${nonce}">
html,body,#map{width:100%;height:100%;margin:0}body{background:#f2f3ed;font:14px system-ui;color:#24392d}
#status{position:absolute;inset:0;display:grid;place-content:center;margin:0;pointer-events:none}
.pin{position:absolute;display:grid;place-items:center;transform:translate(-50%,-100%);background:transparent;border:0;width:36px;height:44px;padding:0 0 5px;cursor:pointer}
.pin::before{content:"";position:absolute;width:25px;height:25px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#147963;box-shadow:0 1px 4px #122b2255;border:2px solid white}
.pin b{position:relative;color:white;font:650 12px system-ui}.pin[aria-pressed=true]::before{background:#a9382e;width:30px;height:30px}.pin[aria-pressed=true],.pin:focus-visible{z-index:2}.pin:focus-visible{outline:2px solid #16316b;border-radius:8px}
</style></head><body><div id="map"></div><p id="status">Loading Austin street map…</p><script nonce="${nonce}" src="/maps/google-renderer.js"></script></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": policy,
        "X-Frame-Options": "SAMEORIGIN",
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}

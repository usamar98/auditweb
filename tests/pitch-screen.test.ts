import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectPitchHomepage,
  screenPitchHomepage,
} from "../lib/server/pitch-screen";
import type { safeFetch } from "../lib/intelligence/network";

const url = "https://business.example.com/shop";
const observedAt = "2026-12-02T14:00:00.000Z";

test("preliminary HTML scoring is reproducible, attributed, bounded and independent of the paid audit", () => {
  const weak = Buffer.from(
    "<html><body><form><input></form><img src='product.jpg'></body></html>",
  );
  const result = inspectPitchHomepage(weak, url, observedAt);
  assert.equal(result.score, 100);
  assert.deepEqual(result, inspectPitchHomepage(weak, url, observedAt));
  assert.equal(result.evidence.observedAt, observedAt);
  assert.equal(result.evidence.url, url);
  assert.equal(result.evidence.findings.length, 6);
  const strong = Buffer.from(
    '<html><head><title>Acme services</title><meta name="description" content="Our services"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><h1>Services</h1><img alt="" src="decoration.png"><form><label>Contact<input name="contact"></label></form></body></html>',
  );
  assert.equal(inspectPitchHomepage(strong, url, observedAt).score, 0);
});

test("a screen uses one bounded public homepage read including a crawl policy check and leaves unavailable evidence unknown", async () => {
  const authorized: string[] = [];
  const options = {
    now: () => new Date(observedAt),
    policy: () => ({
      authorize: async (url: URL) => {
        authorized.push(url.href);
      },
    }),
  };
  const received: string[] = [];
  const read: typeof safeFetch = async (address, opts) => {
    received.push(address);
    assert.equal(opts?.bytes, 300_000);
    assert.ok(opts?.signal && opts?.beforeRequest);
    await opts.beforeRequest(new URL(address));
    return {
      url: address,
      status: 200,
      type: "text/html",
      bytes: Buffer.from("<title>Acme</title>"),
      declaredBytes: null,
    };
  };
  const result = await screenPitchHomepage(url + "?tracking=private#aside", {
    ...options,
    fetch: read,
  });
  assert.equal(result.evidence.source, "homepage");
  assert.deepEqual(received, [url]);
  assert.deepEqual(authorized, [url]);
  const unknown = await screenPitchHomepage(url, {
    ...options,
    fetch: async () => {
      throw new Error("Public page unavailable");
    },
  });
  assert.equal(unknown.score, null);
  assert.deepEqual(unknown.evidence.findings, []);
  assert.equal(unknown.evidence.source, "unknown");
  assert.equal(unknown.evidence.observedAt, observedAt);
  const gate = await screenPitchHomepage(url, {
    ...options,
    fetch: async () => ({
      url,
      status: 200,
      type: "text/html",
      declaredBytes: null,
      bytes: Buffer.from("<html><title>Just a moment...</title></html>"),
    }),
  });
  assert.equal(gate.score, null);
  assert.deepEqual(gate.evidence.findings, []);
  const disallowed = await screenPitchHomepage(
    "https://www.linkedin.com/company/example",
    { ...options, fetch: read },
  );
  assert.equal(disallowed.score, null);
  assert.deepEqual(received, [url]);
});

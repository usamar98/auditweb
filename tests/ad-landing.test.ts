import assert from "node:assert/strict";
import test from "node:test";
import { checkAdLanding, directAdLandingUrl } from "../lib/agency/ad-landing";
import type { SafeResponse } from "../lib/intelligence/network";

const destination = "https://example.com/offers?service=roof";
const now = () => new Date("2026-12-03T13:00:00Z");
const html =
  '<title>Roof inspections</title><h1>Book a roof inspection</h1><a href="/book">Book now</a><form><input required></form>';
const page = (url: string, content = html): SafeResponse => ({
  url,
  bytes: Buffer.from(content),
  status: 200,
  type: "text/html",
  declaredBytes: null,
});

test("only direct public advertiser URLs enter the checker, preserving the advertised path and useful query", () => {
  assert.equal(
    directAdLandingUrl(
      destination + "&gclid=R1&utm_source=google&wbraid=campaign#top",
    ),
    destination,
  );
  for (const url of [
    "https://www.google.co.uk/aclk?adurl=https://example.com/",
    "https://ad.doubleclick.net/path",
    "https://www.googleadservices.com./pagead/aclk",
    "https://t.co/link",
    "https://bit.ly/demo",
    "https://example.com/out?url=https://other.example/",
    "https://example.com/%61clk/foo",
    "https://example.com/track.php?x=548",
    "https://example.com:8443/offers",
    "https://127.0.0.1/demo",
    "https://private.localhost/path",
    "mailto:hi@example.com",
  ])
    assert.equal(directAdLandingUrl(url), null, url);
});

test("a permitted direct landing check observes ad terms, actions, booking and form evidence without fetching linked pages", async () => {
  const fetched: string[] = [],
    authorized: string[] = [];
  const afterRedirect = "https://www.example.com/offers?service=roof";
  const report = await checkAdLanding(
    destination + "&gclid=12345",
    "Book free roof inspections",
    {
      now,
      policy: () => ({
        authorize: async (url) => {
          authorized.push(url.href);
        },
      }),
      fetch: async (url, options) => {
        fetched.push(url);
        assert.equal(options?.bytes, 300_000);
        assert.equal(options?.redirects, 2);
        assert.ok(options?.signal && options.beforeRequest);
        await options.beforeRequest(new URL(url));
        await options.beforeRequest(new URL(afterRedirect));
        return page(afterRedirect);
      },
    },
  );
  assert.deepEqual(fetched, [destination]);
  assert.deepEqual(authorized, [destination, afterRedirect]);
  assert.equal(report.status, "checked");
  assert.equal(report.checkedAt, now().toISOString());
  assert.equal(report.url, afterRedirect);
  assert.match(report.summary, /3 of 4 distinct ad terms/);
  const value = (label: string) =>
    report.signals.find((signal) => signal.label === label)?.value ?? "";
  assert.match(value("Ad terms to review"), /free/);
  assert.match(value("Forms and required fields"), /1 form, 1 required field/);
  assert.match(value("Booking"), /^Booking link detected/);
  assert.match(value("Call to action"), /^Recognized action/);
  assert.ok(
    report.signals.every(
      (s) => !/speed|active ads|visible on mobile/i.test(s.label),
    ),
  );
});

test("landing redirects and robots redirects cannot request paid links, leave the advertiser, or downgrade HTTPS", async () => {
  for (const redirected of [
    "https://google.com/aclk",
    "https://example.com/click?offer=1",
    "https://example.com/sale?gclid=x",
    "http://example.com/insecure",
    "https://another-business.com/sale",
    "https://www.example.com.evil.com/",
  ]) {
    let authorized = 0;
    const result = await checkAdLanding(destination, "roof", {
      now,
      policy: (_signal, guard) => ({
        authorize: async (url) => {
          authorized++;
          await guard(new URL("/robots.txt", url));
          await assert.rejects(guard(new URL(redirected)));
        },
      }),
      fetch: async (url, options) => {
        await options!.beforeRequest!(new URL(url));
        await options!.beforeRequest!(new URL(redirected));
        assert.fail("A disallowed redirect was approved");
      },
    });
    assert.equal(authorized, 1);
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.signals, []);
  }
});

test("unavailable pages, robot exclusions and expired pages carry no negative quality findings", async () => {
  const policy = () => ({ authorize: async () => {} });
  for (const response of [
    { ...page(destination), status: 410 },
    { ...page(destination), type: "application/pdf" },
    page(destination, "<title>Just a moment...</title>"),
    page(destination, "<html><body></body></html>"),
  ]) {
    const result = await checkAdLanding(destination, "roof inspection", {
      now,
      policy,
      fetch: async () => response,
    });
    assert.equal(result.status, "unavailable");
    assert.deepEqual(result.signals, []);
  }
  let requested = false;
  const denied = await checkAdLanding(destination, "roof inspection", {
    now,
    policy: () => ({
      authorize: async () => {
        throw new Error("robots disallows this path");
      },
    }),
    fetch: async (url, options) => {
      await options!.beforeRequest!(new URL(url));
      requested = true;
      return page(url);
    },
  });
  assert.equal(denied.status, "unavailable");
  assert.equal(requested, false);
});

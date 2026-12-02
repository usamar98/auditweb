import { test } from "node:test";
import assert from "node:assert/strict";
import { csvRows } from "../components/workspace/csv";
import { safeHttp } from "../components/workspace/client";
import {
  accessLabel,
  checkoutState,
  offerPath,
  purchaseIntent,
  consumeOffer,
  rememberOffer,
} from "../components/workspace/offer-selection";
import { getActiveOffer } from "../lib/pricing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { WorkspaceOffers } from "../components/workspace/billing";

test("CSV import preserves quoted business names, quotes, and multiline locations", () => {
  const rows = csvRows(
    '\uFEFFwebsite,name,location\r\nhttps://example.com,"Roof, Inc.","North\nAustin"\r\nnext.example,"A ""B""",',
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].url, "https://example.com");
  assert.equal(rows[0].name, "Roof, Inc.");
  assert.equal(rows[0].location, "North\nAustin");
  assert.equal(rows[1].name, 'A "B"');
});
test("CSV import rejects incomplete quotes and missing website headers", () => {
  assert.throws(
    () => csvRows('url,name\nhttps://example.com,"broken'),
    /unclosed/,
  );
  assert.throws(() => csvRows("address,name\n1 Street,A"), /url or website/);
});
test("proposal links only render HTTP or HTTPS destinations", () => {
  for (const source of [
    "javascript:1",
    "data:text/html,example",
    "about:blank",
    "file:///local",
    "/relative",
  ])
    assert.equal(safeHttp(source), undefined);
  assert.equal(
    safeHttp("https://calendar.example/book"),
    "https://calendar.example/book",
  );
});

const freeBuyer = {
  lifetime: false,
  hasSubscription: false,
  subscriptionStatus: "free",
  hasCustomer: false,
};
test("billing displays both priced cards and only enables the open offer", () => {
  for (const active of ["lifetime", "monthly"] as const) {
    const html = renderToStaticMarkup(
      createElement(WorkspaceOffers, {
        active,
        billing: freeBuyer,
        selected: "lifetime",
        busy: false,
        onCheckout: () => {},
      }),
    );
    const $ = load(html);
    assert.deepEqual(
      $("article h3")
        .map((_, n) => $(n).text())
        .get(),
      ["Lifetime", "Monthly"],
    );
    assert.match($("article").eq(0).text(), /\$199 one-time/);
    assert.match($("article").eq(1).text(), /\$199 \/ month/);
    assert.equal($("article button:enabled").length, 1);
    assert.equal(
      $("article:has(button:enabled) h3").text(),
      active === "lifetime" ? "Lifetime" : "Monthly",
    );
  }
});
test("workspace checkout switches from Lifetime to monthly at midnight Karachi time", () => {
  const before = getActiveOffer(new Date("2026-12-16T23:59:59.999+05:00")).id;
  const after = getActiveOffer(new Date("2026-12-17T00:00:00+05:00")).id;
  assert.equal(checkoutState("lifetime", before, freeBuyer).enabled, true);
  assert.equal(checkoutState("monthly", before, freeBuyer).enabled, false);
  assert.equal(checkoutState("lifetime", after, freeBuyer).enabled, false);
  assert.equal(checkoutState("monthly", after, freeBuyer).enabled, true);
  assert.equal(checkoutState("monthly", null, freeBuyer).enabled, false);
});

test("existing subscribers can switch to Lifetime and cannot start a duplicate monthly agreement", () => {
  const subscribed = {
    ...freeBuyer,
    hasCustomer: true,
    hasSubscription: true,
    subscriptionStatus: "active",
  };
  assert.equal(checkoutState("lifetime", "lifetime", subscribed).enabled, true);
  assert.equal(checkoutState("monthly", "monthly", subscribed).enabled, false);
  assert.equal(
    checkoutState("monthly", "monthly", {
      ...subscribed,
      hasSubscription: false,
      subscriptionStatus: "canceled",
    }).enabled,
    true,
  );
  const lifetime = { ...freeBuyer, lifetime: true, hasCustomer: true };
  assert.equal(checkoutState("monthly", "monthly", lifetime).enabled, false);
  assert.equal(checkoutState("lifetime", "lifetime", lifetime).enabled, false);
  assert.equal(accessLabel("agency", lifetime), "Lifetime access");
  assert.equal(accessLabel("free", freeBuyer), "Free preview");
});

test("offer selection restores a legacy paid link without changing a free signup into a purchase", () => {
  assert.equal(purchaseIntent("lifetime", "agency"), "lifetime");
  assert.equal(purchaseIntent(undefined, "professional"), "available");
  assert.equal(purchaseIntent(undefined, "agency"), "available");
  assert.equal(purchaseIntent(undefined, "free"), null);
  assert.equal(purchaseIntent("https://other.example"), null);
  assert.equal(
    offerPath("/login", purchaseIntent("monthly")),
    "/login?offer=monthly",
  );
  const stored = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => stored.get(k) || null,
      setItem: (k: string, v: string) => stored.set(k, v),
      removeItem: (k: string) => stored.delete(k),
    },
  });
  try {
    stored.set("pitchaudit-onboard-plan", "professional:year");
    assert.equal(consumeOffer(), "available");
    assert.equal(consumeOffer(), null);
    rememberOffer("monthly");
    assert.equal(consumeOffer(), "monthly");
    rememberOffer("lifetime");
    rememberOffer(null);
    assert.equal(consumeOffer(), null);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

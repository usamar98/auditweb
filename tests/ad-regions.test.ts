import assert from "node:assert/strict";
import test from "node:test";
import { findAdRegion, suggestAdRegions } from "../lib/agency/ad-regions";

test("targets the actual US state for full names, postal codes, and country-qualified inputs", () => {
  const texas = {
    name: "Texas", code: "TX", country: "US", countryName: "United States",
    countryLocationCode: 2840, locationName: "Texas,United States", locationCode: 21176,
    engines: ["google", "bing", "yahoo"],
  };
  for (const input of [" texas ", "tx", "US-TX", "Texas, US", "Texas, United States"]) {
    assert.deepEqual(findAdRegion(input, "us"), texas);
  }
  const postal = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
  assert.equal(new Set(postal.map(code => findAdRegion(code, "US")?.locationCode)).size, 51);
  assert.ok(postal.every(code => findAdRegion(code, "US")?.code === code));
});

test("scopes shared names and codes to the selected country and preserves actual engine coverage", () => {
  assert.equal(findAdRegion("WA", "AU")?.locationName, "Western Australia,Australia");
  assert.equal(findAdRegion("WA", "US")?.locationName, "Washington,United States");
  assert.equal(findAdRegion("Québec", "CA")?.code, "QC");
  assert.equal(findAdRegion("PB", "PK")?.locationName, "Punjab,Pakistan");
  assert.deepEqual(findAdRegion("Punjab", "PK")?.engines, ["google", "bing"]);
  assert.equal(findAdRegion("Punjab", "IN")?.locationCode, 20466);
  assert.equal(findAdRegion("Punjab", "PK")?.locationCode, 9061357);
});

test("excludes city-qualified inputs, unrelated countries, and marketing aggregates", () => {
  for (const value of ["", "Austin, TX", "Texas, Canada", "France", "Philadelphia"]) {
    assert.equal(findAdRegion(value, "US"), null);
  }
  assert.equal(findAdRegion("India Urban", "IN"), null);
  assert.equal(findAdRegion("Texas", "__proto__"), null);
  assert.deepEqual(suggestAdRegions("TX", "__proto__"), []);
});

test("suggests verified regions within the selected country and prioritizes an exact code", () => {
  assert.equal(suggestAdRegions("CA", "US")[0]?.name, "California");
  assert.equal(suggestAdRegions("US-NY", "US")[0]?.name, "New York");
  assert.deepEqual(suggestAdRegions("pun", "PK").map(region => region.locationName), ["Punjab,Pakistan"]);
  const suggestions = suggestAdRegions("n", "US");
  assert.ok(suggestions.length > 1 && suggestions.length <= 8);
  assert.ok(suggestions.every(region => region.country === "US" && region.name.startsWith("N")));
});

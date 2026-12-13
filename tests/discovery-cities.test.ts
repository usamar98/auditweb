import { test } from "node:test";
import assert from "node:assert/strict";
import { discoveryCityOptions } from "../lib/server/discovery-city-options";
import { resolveCity } from "../lib/server/discovery-open-map";
import { discoveryCountries } from "../lib/discovery/countries";

test("the country menu matches the city database", async () => {
  const { default: cities } = await import("all-the-cities");
  assert.deepEqual(
    discoveryCountries,
    [...new Set(cities.map((c) => c.country))].sort(),
  );
});

test("opening the city picker suggests selectable cities in the chosen country", async () => {
  const popular = await discoveryCityOptions("", "US", true);
  assert.equal(popular.length, 8);
  assert.ok(popular.includes("New York City, NY"));
  assert.equal(new Set(popular).size, popular.length);
  const other = await discoveryCityOptions("", "PK", true);
  assert.ok(other.includes("Karachi"));
  const city = await resolveCity(
    { city: other[0], country: "PK" },
    { requireUnique: true },
  );
  assert.match(city.label, /, PK$/);
  assert.deepEqual(await discoveryCityOptions("", "invalid", true), []);
});

test("city picker prioritizes exact matches, includes US states and accepts selected values", async () => {
  const suggestions = await discoveryCityOptions("austin", "us");
  assert.equal(suggestions[0], "Austin, TX");
  assert.ok(suggestions.length <= 8);
  assert.ok(suggestions.includes("Austin, MN"));
  assert.deepEqual(await discoveryCityOptions("Austin, mn", "US"), [
    "Austin, MN",
  ]);
  const result = await resolveCity({
    industry: "Plumbing",
    city: suggestions[0],
    country: "US",
  });
  assert.match(result.label, /Austin, TX/);
});

test("city picker constrains the query, folds accents, and excludes other countries", async () => {
  assert.deepEqual(await discoveryCityOptions("a", "US"), []);
  assert.deepEqual(await discoveryCityOptions("austin", "invalid"), []);
  assert.deepEqual(await discoveryCityOptions("austin, tx, extra", "US"), []);
  assert.equal((await discoveryCityOptions("sao paulo", "BR"))[0], "São Paulo");
  assert.ok(!(await discoveryCityOptions("aust", "GB")).includes("Austin, TX"));
  const broad = await discoveryCityOptions("sa", "US");
  assert.equal(broad.length, 8);
  assert.equal(new Set(broad).size, 8);
});

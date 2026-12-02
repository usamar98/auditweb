import assert from "node:assert/strict";
import test from "node:test";
import {
  adLocationOptions,
  resolveAdLocation,
} from "../lib/agency/ad-location";

test("city or state search resolves full names and common abbreviations within the selected country", async () => {
  const texas = await resolveAdLocation("Texas", "us", "auto");
  assert.equal(texas.kind, "state");
  assert.equal(texas.label, "Texas, US");
  assert.deepEqual(await resolveAdLocation(" tx ", "US", "auto"), texas);
  const austin = await resolveAdLocation("Austin, Texas", "US", "auto");
  assert.equal(austin.kind, "city");
  assert.equal(austin.label, "Austin, TX, US");
  assert.deepEqual(await resolveAdLocation("Austin, TX", "US", "city"), austin);
  assert.equal(
    (await resolveAdLocation("Punjab", "PK", "state")).label,
    "Punjab, PK",
  );
  assert.equal(
    (await resolveAdLocation("ON", "CA", "auto")).label,
    "Ontario, CA",
  );
  await assert.rejects(
    resolveAdLocation("TX", "PK", "auto"),
    /City or state not found/,
  );
  await assert.rejects(
    resolveAdLocation("Austin", "US", "state"),
    /State or province not found/,
  );
});

test("ambiguous city and state names require a choice and both suggestions resolve", async () => {
  for (const [term, city, stateCode] of [
    ["New York", "New York City, NY", "NY"],
    ["Washington", "Washington, DC", "WA"],
  ]) {
    await assert.rejects(
      resolveAdLocation(term, "US", "auto"),
      /Choose the city or the state/,
    );
    const suggestions = await adLocationOptions(term, "US");
    for (const [kind, value] of [
      ["city", city],
      ["state", term],
    ] as const) {
      const option = suggestions.find(
        (s) => s.kind === kind && s.value === value,
      );
      assert.ok(option, `Missing ${kind} suggestion for ${value}`);
      const resolved = await resolveAdLocation(option.value, "US", option.kind);
      assert.equal(resolved.label, value + ", US");
      assert.equal(resolved.kind, kind);
    }
    assert.equal(
      (await resolveAdLocation(stateCode, "US", "auto")).kind,
      "state",
    );
  }
  assert.equal(
    (await resolveAdLocation("New York", "US")).label,
    "New York City, NY, US",
  );
});

test("country-scoped suggestions resolve non-US cities with accents and commas", async () => {
  assert.deepEqual(await adLocationOptions("a", "US"), []);
  assert.deepEqual(await adLocationOptions("Texas", "invalid"), []);
  const suggestions = await adLocationOptions("Basford", "GB");
  const city = suggestions.find((s) => s.value === "Basford, Stoke-on-Trent");
  assert.ok(city);
  assert.equal(
    (await resolveAdLocation(city.value, "GB", city.kind)).label,
    "Basford, Stoke-on-Trent, GB",
  );
  assert.equal(
    (await resolveAdLocation("sao paulo", "BR", "city")).label,
    "São Paulo, BR",
  );
});

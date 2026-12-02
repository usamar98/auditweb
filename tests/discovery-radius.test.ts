import assert from "node:assert/strict";
import test from "node:test";
import {
  discoveryQuerySchema,
  opportunitySchema,
} from "../lib/discovery/types";
import { DISCOVERY_RESULT_LIMIT } from "../lib/discovery/limits";
import { searchDirectory, searchOpenSources } from "../lib/server/discovery";
import { distanceKm, pointAtDistance } from "../lib/server/discovery-geo";
import { searchOpenMap } from "../lib/server/discovery-open-map";
import {
  discoveryTiles,
  overtureListing,
} from "../lib/server/discovery-overture";

const checkedAt = "2026-12-01T00:00:00.000Z";
const center = { latitude: 30.26, longitude: -97.74, label: "Austin, TX, US" };
const market = { industry: "Roofing", city: "Austin, TX", country: "US" };
const query = discoveryQuerySchema.parse({ ...market, radiusKm: 5 });
const place = {
  id: "123abc45-example",
  "@name": "Roofing Co",
  confidence: 0.9,
  basic_category: "roofing",
  websites: "[]",
};

test("search radius validates presets while legacy signed market snapshots keep their shape", () => {
  assert.equal(discoveryQuerySchema.parse(market).radiusKm, 15);
  assert.throws(() => discoveryQuerySchema.parse({ ...market, radiusKm: 2 }));
  const row = overtureListing(
    place,
    query,
    center,
    checkedAt,
    center.longitude,
    center.latitude,
    "2026-11-18.0",
  );
  assert.ok(row);
  const saved = opportunitySchema.parse({ ...row, market });
  assert.deepEqual(saved.market, market);
  assert.equal(
    discoveryQuerySchema.parse({ ...market, radiusKm: 50 }).radiusKm,
    50,
  );
});

test("Overture filters exact distances and samples the selected radius, including near the antimeridian", () => {
  const point = pointAtDistance(center, 5.05, 90);
  assert.equal(
    overtureListing(
      place,
      query,
      center,
      checkedAt,
      point.longitude,
      point.latitude,
      "2026-11-18.0",
    ),
    null,
  );
  const wider = { ...query, radiusKm: 25 as const };
  const row = overtureListing(
    place,
    wider,
    center,
    checkedAt,
    point.longitude,
    point.latitude,
    "2026-11-18.0",
  );
  assert.ok(row && Math.abs(row.distanceKm! - 5.05) < 0.001);
  assert.notDeepEqual(
    discoveryTiles(center, 5).slice(0, 3),
    discoveryTiles(center, 25).slice(0, 3),
  );
  const edge = { latitude: 0, longitude: 179.99 };
  assert.ok(
    Math.abs(distanceKm(edge, pointAtDistance(edge, 10, 90)) - 10) < 0.001,
  );
  assert.ok(
    discoveryTiles(edge, 50).every(
      ([x, y]) => x >= 0 && x < 2 ** 14 && y >= 0 && y < 2 ** 14,
    ),
  );
});

test("open map sends radius in metres and filters the centres of ways, nodes and relations", async (t) => {
  const point = (distance: number) => pointAtDistance(center, distance, 90);
  const rows = Array.from({ length: 45 }, (_, i) => {
    const location = point(i === 0 ? 5.5 : 3);
    const coords = { lat: location.latitude, lon: location.longitude };
    return {
      type: i % 2 ? "way" : "node",
      id: i + 1,
      tags: { name: "Business " + i },
      ...(i % 2 ? { center: coords } : coords),
    };
  });
  t.mock.method(globalThis, "fetch", async (_url: RequestInfo | URL, init: RequestInit) => {
    const q = (init.body as URLSearchParams).get("data")!;
    assert.ok(q.includes("(around:5000,30.26,-97.74)"));
    assert.ok(q.includes("out body center"));
    return Response.json({ elements: rows });
  });
  const found = await searchOpenMap(query, center, checkedAt);
  assert.equal(found.length, 30);
  assert.ok(
    found.every((item) => item.name !== "Business 0" && item.distanceKm! <= 5),
  );
});

test("licensed directory requests the selected radius and includes neighbouring localities", async (t) => {
  const outside = pointAtDistance(center, 6, 90),
    inside = pointAtDistance(center, 4, 90);
  t.mock.method(globalThis, "fetch", async (_url: RequestInfo | URL, init: RequestInit) => {
    const [task] = JSON.parse(String(init.body));
    assert.equal(task.location_coordinate, "30.26,-97.74,5");
    assert.deepEqual(task.filters, [["address_info.country_code", "=", "US"]]);
    assert.equal(task.limit, 30);
    const item = {
      title: "Roofing Co",
      place_id: "inside",
      address: "Nearby town",
      ...inside,
    };
    return Response.json({
      tasks: [
        {
          status_code: 20000,
          result: [
            {
              items: [
                item,
                { ...item, ...outside, place_id: "outside" },
                { ...item, latitude: null, place_id: "unlocated" },
              ],
            },
          ],
        },
      ],
    });
  });
  const rows = await searchDirectory(query, center, checkedAt);
  assert.deepEqual(
    rows.map((row) => row.id),
    ["dataforseo:inside"],
  );
  assert.ok(rows[0].distanceKm! < 5);
});

test("a sparse directory yields to a fuller verified source; duplicate records cannot fill a batch", async () => {
  const row = overtureListing(
    place,
    query,
    center,
    checkedAt,
    center.longitude,
    center.latitude,
    "2026-11-18.0",
  )!;
  const unique = Array.from({ length: 40 }, (_, i) => ({
    ...row,
    id: "osm:" + i,
    name: "Business " + i,
    source: "openstreetmap" as const,
  }));
  const primary = [
    { ...row, name: "Roofing Inc", location: "123 Main Street, Austin" },
  ];
  const batch = await searchOpenSources(
    async () => primary,
    async () => [...Array(30).fill(unique[0]), ...unique],
  );
  assert.equal(batch.provider, "openstreetmap");
  assert.equal(batch.rows.length, DISCOVERY_RESULT_LIMIT);
  assert.equal(
    new Set(batch.rows.map((r) => r.id)).size,
    DISCOVERY_RESULT_LIMIT,
  );
  const duplicate = [{ ...primary[0], id: "duplicate" }];
  const sparse = await searchOpenSources(
    async () => [...primary, ...duplicate],
    async () => [],
  );
  assert.equal(sparse.rows.length, 1);
});

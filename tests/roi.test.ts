import test from "node:test";
import assert from "node:assert/strict";
import { calculateRoi, initialScenario } from "../lib/roi";
test("conversion scenario keeps fractional customers and negative outcomes", () => {
  assert.deepEqual(calculateRoi(initialScenario), {
    clicks: 600,
    leads: 12,
    improved: 18,
    extra: 6,
    customers: 1.5,
    revenue: 1500,
  });
  assert.equal(
    calculateRoi({ ...initialScenario, proposed: 1 })?.revenue,
    -1500,
  );
  assert.equal(calculateRoi({ ...initialScenario, cpc: 0 }), null);
  assert.equal(calculateRoi({ ...initialScenario, close: 101 }), null);
});

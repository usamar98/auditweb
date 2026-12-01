import test from "node:test";
import assert from "node:assert/strict";
import { compareAdCopy } from "../lib/ad-relevance";
test("ad review compares distinct whole terms in measured page text", () => {
  const review = compareAdCopy("Roof repair. Roof hail repair today!", {
    title: "Austin roofing",
    description: "Service hours",
    headings: [{ level: 1, text: "Roof inspection" }],
  });
  assert.deepEqual(review.matched, ["roof"]);
  assert.deepEqual(review.absent, ["repair", "hail"]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { csvRows } from "../components/workspace/csv";
import { safeHttp } from "../components/workspace/client";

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

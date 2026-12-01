import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeHosted,
  collectionPolicy,
  type HostedVm,
} from "../worker/hosted";
import { inspectHtml } from "../lib/intelligence/observations";
import { prepareCapture } from "../worker/capture";
const job = {
  id: "job",
  lease: "sensitive-lease",
  url: "https://example.org/",
  services: ["Web design"],
  allowAI: false,
  allowPageSpeed: false,
};
function mockVm(failSeal = false) {
  const order: string[] = [];
  let input: unknown;
  const { raw } = inspectHtml(
    Buffer.from("<main><h1>Fixture</h1></main>"),
    job.url,
  );
  const report = {
    url: job.url,
    raw,
    usage: [],
    limitations: [],
    advertising: { status: "Advertising activity unknown" },
  };
  const vm: HostedVm = {
    async writeJob(value) {
      input = value;
      order.push("input");
    },
    async run(operation) {
      order.push(operation);
      return 0;
    },
    async read(file) {
      return Buffer.from(
        JSON.stringify(
          file.endsWith("report.json")
            ? report
            : {
                screenshot: "/9j/4AAQSkZJRg==",
                rendered: {
                  width: 390,
                  visiblePrimaryAction: true,
                  horizontalOverflow: false,
                },
              },
        ),
      );
    },
    async seal() {
      order.push("deny-all");
      if (failSeal) throw new Error("Cannot seal");
    },
    async stop() {
      order.push("stopped");
    },
  };
  return { vm, order, input: () => input };
}
test("hosted scanner separates collection from a sealed browser VM, and closes it", async (t) => {
  const prior = process.env.VERCEL_SANDBOX_SNAPSHOT_ID;
  process.env.VERCEL_SANDBOX_SNAPSHOT_ID = "snap_test";
  t.after(() => {
    if (prior === undefined) delete process.env.VERCEL_SANDBOX_SNAPSHOT_ID;
    else process.env.VERCEL_SANDBOX_SNAPSHOT_ID = prior;
  });
  const mock = mockVm();
  const { result, screenshot } = await analyzeHosted(job, async (id) => {
    assert.equal(id, "snap_test");
    return mock.vm;
  });
  assert.deepEqual(mock.order, [
    "input",
    "collect",
    "deny-all",
    "render",
    "stopped",
  ]);
  assert.equal(JSON.stringify(mock.input()).includes(job.lease), false);
  assert.equal(result.raw.rendered?.width, 390);
  assert.ok(screenshot);
  assert.ok(result.usage.some((x) => x.provider === "vercel-sandbox"));
  assert.ok(
    typeof collectionPolicy === "object" &&
      collectionPolicy.subnets?.deny?.includes("169.254.0.0/16"),
  );
});
test("firewall failure prevents browser launch; free jobs skip it", async (t) => {
  const prior = process.env.VERCEL_SANDBOX_SNAPSHOT_ID;
  process.env.VERCEL_SANDBOX_SNAPSHOT_ID = "snap_test";
  t.after(() => {
    if (prior === undefined) delete process.env.VERCEL_SANDBOX_SNAPSHOT_ID;
    else process.env.VERCEL_SANDBOX_SNAPSHOT_ID = prior;
  });
  const blocked = mockVm(true);
  await assert.rejects(
    analyzeHosted(job, async () => blocked.vm),
    /Cannot seal/,
  );
  assert.deepEqual(blocked.order, ["input", "collect", "deny-all", "stopped"]);
  const limited = mockVm();
  await analyzeHosted({ ...job, limited: true }, async () => limited.vm);
  assert.deepEqual(limited.order, ["input", "collect", "stopped"]);
});
test("static replay drops scripts, handlers, frames and form destinations", async () => {
  const replay = await prepareCapture(
    job.url,
    '<script>alert(1)</script><iframe src="https://example.org"></iframe><form action="/submit"><button onclick="alert(2)">Quote</button></form>',
    {},
  );
  assert.doesNotMatch(replay.html, /<script|<iframe|onclick=|action=/i);
  assert.match(replay.html, /Quote/);
});

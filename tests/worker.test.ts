import { test } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const testToken = "local-test-secret-with-at-least-32-chars";
function child(name: string, env: Record<string, string>) {
  return fork(path.resolve("worker", name), [], {
    execArgv: ["--import", "tsx"],
    env: { ...process.env, ...env },
    silent: true,
  });
}
test(
  "leased worker reports an invalid destination and retries a failed result delivery",
  { timeout: 17000 },
  async (t) => {
    let claimed = false,
      delivered = 0;
    let complete: () => void = () => {};
    const done = new Promise<void>((r) => {
      complete = r;
    });
    const server = createServer(async (req, res) => {
      assert.equal(req.headers.authorization, "Bearer " + testToken);
      res.setHeader("content-type", "application/json");
      if (req.url === "/api/worker/claim") {
        const job = claimed
          ? null
          : {
              id: "job-1",
              lease: "lease-1",
              url: "http://127.0.0.1/home",
              services: [],
            };
        claimed = true;
        res.end(JSON.stringify({ data: { job } }));
        return;
      }
      assert.equal(req.url, "/api/worker/fail");
      const parts = [];
      for await (const part of req) parts.push(part);
      const report = JSON.parse(Buffer.concat(parts).toString("utf8"));
      assert.equal(report.id, "job-1");
      assert.equal(report.lease, "lease-1");
      assert.match(report.error, /outside/);
      delivered++;
      if (delivered === 1) {
        res.writeHead(503).end("{}");
        return;
      }
      res.end("{}");
      complete();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    const proc = child("main.ts", {
      APP_URL: "http://127.0.0.1:" + addr.port,
      WORKER_API_TOKEN: testToken,
      WORKER_POLL_MS: "1000",
      NODE_ENV: "test",
    });
    t.after(() => {
      proc.kill();
      server.closeAllConnections();
      server.close();
    });
    await done;
    assert.equal(delivered, 2);
  },
);
const executable =
  process.env.CAPTURE_CHROMIUM_PATH || chromium.executablePath();
test(
  "authenticated capture returns a mobile JPEG with observed layout and disabled page scripts",
  { skip: !existsSync(executable), timeout: 60000 },
  async (t) => {
    const proc = child("capture-server.ts", {
      CAPTURE_PORT: "0",
      BROWSER_CAPTURE_TOKEN: testToken,
      CAPTURE_CHROMIUM_PATH: executable,
    });
    t.after(() => proc.kill());
    let diagnostic = "";
    proc.stderr?.on("data", (part) => { diagnostic = (diagnostic + String(part)).slice(-1200); });
    const [ready] = await Promise.race([
      once(proc, "message"),
      once(proc, "exit").then(([code]) => { throw new Error("Capture service exited before listening (" + code + "). " + diagnostic); }),
    ]);
    const fixture = {
      url: "https://example.org/",
      html: '<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><button>Get a quote</button><div id="wide" style="width:600px">Services</div><script>document.getElementById("wide").remove()</script></body></html>',
      assets: [],
    };
    const url = "http://127.0.0.1:" + ready.port + "/capture";
    const request = (token: string) =>
      fetch(url, {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: JSON.stringify(fixture),
      });
    assert.equal((await request("invalid")).status, 404);
    const response = await request(testToken);
    assert.equal(response.status, 200);
    const out = await response.json();
    assert.equal(out.rendered.width, 390);
    assert.equal(out.rendered.horizontalOverflow, true);
    assert.equal(out.rendered.visiblePrimaryAction, true);
    assert.deepEqual(
      [...Buffer.from(out.screenshot, "base64").subarray(0, 2)],
      [255, 216],
    );
  },
);

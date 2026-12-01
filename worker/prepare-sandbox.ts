import { readFile } from "node:fs/promises";
import { Sandbox } from "@vercel/sandbox";
import { sandboxCredentials } from "./sandbox-auth";

const sourceFiles = [
  "worker/remote-entry.ts",
  "worker/analyze.ts",
  "worker/capture.ts",
  "worker/render.ts",
  "worker/policy.ts",
  ...["generate", "network", "observations", "providers", "score", "types"].map(
    (name) => "lib/intelligence/" + name + ".ts",
  ),
];
const packages = [
  "cheerio",
  "ipaddr.js",
  "playwright",
  "robots-parser",
  "tsx",
  "zod",
];
async function prepare() {
  const root = JSON.parse(await readFile("package.json", "utf8"));
  const dependencies = Object.fromEntries(
    packages.map((name) => [name, root.dependencies[name]]),
  );
  const vm = await Sandbox.create({
    ...sandboxCredentials(),
    image: "vercel/sandbox/node:24",
    persistent: false,
    timeout: 900000,
    resources: { vcpus: 2 },
  });
  let saved = false;
  try {
    await vm.createUser("pitchaudit");
    const files = await Promise.all(
      sourceFiles.map(async (path) => ({
        path: "/vercel/sandbox/" + path,
        content: await readFile(path),
      })),
    );
    await vm.writeFiles([
      ...files,
      {
        path: "/vercel/sandbox/package.json",
        content: Buffer.from(JSON.stringify({ private: true, dependencies })),
      },
    ]);
    async function run(cmd: string, args: string[], sudo = false) {
      const result = await vm.runCommand({
        cmd,
        args,
        sudo,
        cwd: "/vercel/sandbox",
        env: { PLAYWRIGHT_BROWSERS_PATH: "/vercel/sandbox/browsers" },
      });
      if (result.exitCode !== 0)
        throw new Error(
          "Snapshot preparation failed at " +
            cmd +
            ": " +
            (await result.stderr()).slice(-600),
        );
    }
    await run("npm", [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
    ]);
    await run(
      "/vercel/sandbox/node_modules/.bin/playwright",
      ["install-deps", "chromium"],
      true,
    );
    await run("/vercel/sandbox/node_modules/.bin/playwright", [
      "install",
      "--only-shell",
      "chromium",
    ]);
    await run("chmod", ["-R", "a+rX", "/vercel/sandbox"], true);
    const snap = await vm.snapshot();
    saved = true;
    console.log("VERCEL_SANDBOX_SNAPSHOT_ID=" + snap.snapshotId);
  } finally {
    if (!saved) await vm.stop();
  }
}
void prepare().catch((err) => {
  console.error(
    err instanceof Error ? err.message : "Snapshot preparation failed.",
  );
  process.exitCode = 1;
});

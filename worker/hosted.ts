import { Sandbox, type NetworkPolicy } from "@vercel/sandbox";
import { captureOutput } from "./capture";
import { validatePublicUrl } from "../lib/intelligence/network";
import { deriveFindings } from "../lib/intelligence/observations";
import { interpret, pageSpeed } from "../lib/intelligence/providers";
import { defaultRecommendations } from "../lib/intelligence/generate";
import { scoreOpportunity } from "../lib/intelligence/score";
import type { AuditResult } from "../lib/intelligence/types";
import { sandboxCredentials } from "./sandbox-auth";
import type { AuditJob } from "./analyze";

export const collectionPolicy: NetworkPolicy = {
  subnets: {
    allow: ["0.0.0.0/0", "2000::/3"],
    deny: [
      "0.0.0.0/8",
      "10.0.0.0/8",
      "100.64.0.0/10",
      "127.0.0.0/8",
      "169.254.0.0/16",
      "172.16.0.0/12",
      "192.0.0.0/24",
      "192.0.2.0/24",
      "192.31.196.0/24",
      "192.52.193.0/24",
      "192.88.99.0/24",
      "192.168.0.0/16",
      "192.175.48.0/24",
      "198.18.0.0/15",
      "198.51.100.0/24",
      "203.0.113.0/24",
      "224.0.0.0/4",
      "240.0.0.0/4",
      "2001::/23",
      "2001:db8::/32",
      "2002::/16",
      "2620:4f:8000::/48",
      "3fff::/20",
    ],
  },
};
export interface HostedVm {
  writeJob: (job: unknown) => Promise<unknown>;
  run: (operation: "collect" | "render") => Promise<number | null>;
  read: (path: string) => Promise<Buffer | null>;
  seal: () => Promise<unknown>;
  stop: () => Promise<unknown>;
}
async function openVm(snapshotId: string): Promise<HostedVm> {
  const vm = await Sandbox.create({
    ...sandboxCredentials(),
    source: { type: "snapshot", snapshotId },
    persistent: false,
    timeout: 125000,
    resources: { vcpus: 1 },
    networkPolicy: collectionPolicy,
    ports: [],
  });
  const user = vm.asUser("pitchaudit");
  return {
    writeJob: (job: unknown) =>
      user.writeFiles([
        {
          path: "/tmp/audit-job.json",
          content: Buffer.from(JSON.stringify(job)),
        },
      ]),
    run: async (operation: "collect" | "render") => {
      const r = await user.runCommand({
        cmd: "node",
        args: [
          "--import",
          "tsx",
          "/vercel/sandbox/worker/remote-entry.ts",
          operation,
        ],
        cwd: "/vercel/sandbox",
        env: { PLAYWRIGHT_BROWSERS_PATH: "/vercel/sandbox/browsers" },
      });
      return r.exitCode;
    },
    read: (path: string) => user.readFileToBuffer({ path }),
    seal: () => vm.updateNetworkPolicy("deny-all"),
    stop: () => vm.stop(),
  };
}
export async function analyzeHosted(
  job: AuditJob,
  createVm: (id: string) => Promise<HostedVm> = openVm,
) {
  const url = validatePublicUrl(job.url).href;
  const snapshot = process.env.VERCEL_SANDBOX_SNAPSHOT_ID;
  if (!snapshot)
    throw new Error(
      "The hosted audit runtime needs a prepared Vercel Sandbox snapshot.",
    );
  const vm = await createVm(snapshot);
  let result: AuditResult;
  let screenshot: string | undefined;
  try {
    // The VM receives no job lease, provider secrets, or workspace credentials.
    await vm.writeJob({
      url,
      limited: job.limited,
      services: job.services ?? [],
      businessName: job.businessName,
      industry: job.industry,
      allowCapture: job.allowCapture,
    });
    if ((await vm.run("collect")) !== 0) {
      const reason = await vm.read("/tmp/audit-error.txt");
      throw new Error(
        reason?.toString("utf8").slice(0, 300) ||
          "Public website collection failed.",
      );
    }
    const data = await vm.read("/tmp/audit-report.json");
    if (!data || data.length > 1_000_000)
      throw new Error("The collector returned no usable report.");
    result = JSON.parse(data.toString("utf8"));
    validatePublicUrl(result.url);
    result.usage.push({
      provider: "vercel-sandbox",
      operation: "audit_session",
      units: 1,
    });
    if (!job.limited && job.allowCapture !== false) {
      // Fail closed if the external firewall cannot be sealed before Chromium starts.
      await vm.seal();
      try {
        if ((await vm.run("render")) !== 0) throw new Error("Capture failed.");
        const data = await vm.read("/tmp/audit-capture.json");
        if (!data || data.length > 1_500_000)
          throw new Error("Invalid capture size.");
        const capture = captureOutput.parse(JSON.parse(data.toString("utf8")));
        screenshot = capture.screenshot;
        result.raw.rendered = capture.rendered;
        result.usage.push({
          provider: "browser",
          operation: "mobile_capture",
          units: 1,
        });
        result.limitations.push(
          "Mobile capture replays static HTML and bounded same-origin assets with page scripts and network access disabled.",
        );
      } catch {
        result.limitations.push(
          "The isolated browser could not capture this page.",
        );
      }
    }
  } finally {
    await vm.stop();
  }
  if (
    !job.limited &&
    job.allowPageSpeed !== false &&
    process.env.PAGESPEED_API_KEY
  ) {
    result.limitations = result.limitations.filter(
      (value) => !value.startsWith("PageSpeed measurements were not collected"),
    );
    await Promise.all(
      (["mobile", "desktop"] as const).map(async (device) => {
        try {
          result.raw.performance[device] = await pageSpeed(
            result.url,
            device,
            result.usage,
          );
        } catch {
          result.limitations.push(
            "PageSpeed did not return a " + device + " measurement.",
          );
        }
      }),
    );
  }
  result.findings = deriveFindings(result.raw, result.url);
  result.score = scoreOpportunity(
    result.findings,
    job.services ?? [],
    result.advertising.status,
  );
  const name = job.businessName || new URL(result.url).hostname;
  result.recommendations =
    !job.limited && job.allowAI !== false
      ? await interpret(result.findings, name, result.usage, result.limitations)
      : defaultRecommendations(result.findings, name);
  return { result, screenshot };
}

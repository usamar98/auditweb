import { readFile, writeFile } from "node:fs/promises";
import { analyze, type AuditJob } from "./analyze";
import { captureInput } from "./capture";
import { render } from "./render";

// Runs in a fresh VM. Only the trusted program chooses paths and commands.
async function main() {
  if (process.argv[2] === "collect") {
    const job: AuditJob = JSON.parse(
      await readFile("/tmp/audit-job.json", "utf8"),
    );
    const { result } = await analyze(
      { ...job, allowAI: false, allowPageSpeed: false },
      async (input) => {
        await writeFile("/tmp/audit-replay.json", JSON.stringify(input));
      },
    );
    await writeFile("/tmp/audit-report.json", JSON.stringify(result));
  } else if (process.argv[2] === "render") {
    const replay = captureInput.parse(
      JSON.parse(await readFile("/tmp/audit-replay.json", "utf8")),
    );
    const output = await render(replay);
    await writeFile("/tmp/audit-capture.json", JSON.stringify(output));
  } else throw new Error("Unknown audit operation.");
}
void main().catch((error) => {
  // Write a bounded error report rather than forwarding browser logs or full command output.
  return writeFile(
    "/tmp/audit-error.txt",
    error instanceof Error ? error.message.slice(0, 300) : "Audit step failed.",
  ).finally(() => {
    process.exitCode = 1;
  });
});

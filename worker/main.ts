import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { analyze } from "./analyze";

const opts = z
  .object({
    APP_URL: z.string().url(),
    WORKER_API_TOKEN: z.string().min(32),
    WORKER_POLL_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
  })
  .parse(process.env);
const app = new URL(opts.APP_URL);
if (
  app.protocol !== "https:" &&
  !(
    process.env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(app.hostname)
  )
)
  throw new Error("APP_URL must use HTTPS outside local development.");
const claimed = z.object({
  id: z.string().min(1),
  lease: z.string().min(1),
  url: z.string().url(),
  services: z.array(z.string()).default([]),
  businessName: z.string().nullish(),
  industry: z.string().nullish(),
  limited: z.boolean().optional(),
  allowAI: z.boolean().optional(),
  allowPageSpeed: z.boolean().optional(),
  allowCapture: z.boolean().optional(),
});
const stop = new AbortController();
const requestStop = () => stop.abort();
process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);
function log(event: string, jobId?: string) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, jobId }));
}
async function send(path: string, data: unknown) {
  const response = await fetch(new URL("/api/worker/" + path, app), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: "Bearer " + opts.WORKER_API_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if (!response.ok)
    throw new Error("Worker API responded with HTTP " + response.status + ".");
  const parsed = await response.json();
  return parsed.data ?? parsed;
}
type Delivery = {
  id: string;
  lease: string;
  result?: Awaited<ReturnType<typeof analyze>>;
  failure?: string;
};
const cache = new Map<string, Delivery>();
async function processNext() {
  const { job } = await send("claim", {});
  if (!job) return false;
  const value = claimed.parse(job);
  log("audit.claimed", value.id);
  let pending = cache.get(value.id);
  if (!pending) {
    pending = { id: value.id, lease: value.lease };
    try {
      pending.result = await analyze({
        ...value,
        businessName: value.businessName ?? undefined,
        industry: value.industry ?? undefined,
      });
    } catch (error) {
      pending.failure =
        error instanceof Error
          ? error.message.slice(0, 300)
          : "The website could not be analyzed.";
    }
    if (cache.size >= 16) cache.delete(cache.keys().next().value!);
    cache.set(value.id, pending);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (pending.result)
        await send("complete", {
          id: value.id,
          lease: value.lease,
          ...pending.result,
        });
      else
        await send("fail", {
          id: value.id,
          lease: value.lease,
          error: pending.failure,
        });
      cache.delete(value.id);
      log(pending.result ? "audit.completed" : "audit.failed", value.id);
      return true;
    } catch {
      if (attempt < 2) await pause(1000 * (attempt + 1));
    }
  }
  log("audit.delivery_pending", value.id);
  return true;
}
async function main() {
  log("worker.started");
  while (!stop.signal.aborted) {
    try {
      if (await processNext()) continue;
    } catch {
      log("worker.api_unavailable");
    }
    await pause(opts.WORKER_POLL_MS, undefined, { signal: stop.signal }).catch(
      () => {},
    );
  }
  log("worker.stopped");
}
void main().catch(() => {
  log("worker.failed");
  process.exitCode = 1;
});

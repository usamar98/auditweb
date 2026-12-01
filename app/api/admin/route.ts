import { z } from "zod";
import {
  body,
  handle,
  HttpError,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import {
  checked,
  getAdmin,
  requireWorkspace,
  service,
} from "@/lib/server/session";
async function admin() {
  const w = await requireWorkspace();
  if (!(await getAdmin()))
    throw new HttpError(403, "Administrator access required.");
  return w;
}
export const GET = (req: Request) =>
  handle(async () => {
    await admin();
    const db = service(),
      start = Math.max(
        0,
        (Math.min(
          10000,
          Math.floor(Number(new URL(req.url).searchParams.get("page")) || 1),
        ) -
          1) *
          100,
      );
    const read = (table: string, cols: string) =>
      db
        .from(table)
        .select(cols)
        .order("created_at", { ascending: false })
        .range(start, start + 99)
        .then(checked);
    const [
      users,
      subscriptions,
      payments,
      jobs,
      usage,
      transactions,
      plans,
      metrics,
    ] = await Promise.all([
      read(
        "profiles",
        "id,email,suspended,created_at,workspaces!owner_id(id,name)",
      ),
      read(
        "subscriptions",
        "workspace_id,plan_id,status,expires_at,created_at",
      ),
      read("payments", "workspace_id,amount,currency,refunded,kind,created_at"),
      read(
        "background_jobs",
        "id,status,attempts,priority,created_at,updated_at,error",
      ),
      read("api_usage", "provider,operation,units,created_at"),
      read("credit_transactions", "workspace_id,source,amount,created_at"),
      db.from("plans").select("*").then(checked),
      db.rpc("operational_metrics").then(checked),
    ]);
    return ok({
      users,
      subscriptions,
      payments,
      jobs,
      usage,
      transactions,
      plans,
      metrics,
      health: {
        database: "Connected",
        stripe: !!process.env.STRIPE_SECRET_KEY,
        workerConfigured: !!process.env.WORKER_API_TOKEN,
        discoveryConfigured:
          process.env.DATAFORSEO_LICENSE_CONFIRMED === "true",
      },
    });
  });
const number = z.number().int().min(0).max(1000000);
const mutation = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("suspend"),
    userId: uuid,
    suspended: z.boolean(),
  }),
  z.object({
    action: z.literal("credits"),
    workspaceId: uuid,
    amount: z.number().int().min(-100000).max(100000),
    reason: z.string().trim().min(3).max(200),
    requestId: uuid,
  }),
  z.object({ action: z.literal("retry"), jobId: uuid }),
  z.object({
    action: z.literal("plan"),
    id: z.enum(["free", "professional", "agency"]),
    package_limit: number,
    prospect_limit: number,
    monitor_limit: number,
    discovery_limit: number,
  }),
  z.object({
    action: z.literal("announcement"),
    message: z.string().trim().min(3).max(700),
  }),
]);
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await admin(),
      v = mutation.parse(await body(req, 4096)),
      db = service();
    if (v.action === "suspend" && v.userId === w.userId)
      throw new HttpError(400, "You cannot suspend your current account.");
    if (v.action === "credits")
      checked(
        await db.rpc("admin_credit", {
          wid: v.workspaceId,
          amount: v.amount,
          actor: w.userId,
          reason: v.reason,
          request_id: v.requestId,
        }),
      );
    else
      checked(
        await db.rpc("admin_change", {
          actor: w.userId,
          cmd: v.action,
          doc: v,
        }),
      );
    return ok({ saved: true });
  });

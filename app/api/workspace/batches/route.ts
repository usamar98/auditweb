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
  limit,
  requireWorkspace,
  service,
} from "@/lib/server/session";
import { scheduleAuditWork } from "@/lib/server/audit-dispatch";
import { schedulePitchPackages } from "@/lib/server/pitch-batches";
export const maxDuration = 90;

const mutation = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    id: uuid,
    ids: z.array(uuid).min(1).max(50),
  }),
  z.object({
    action: z.enum(["generate", "retry", "enrich"]),
    id: uuid,
    ids: z.array(uuid).min(1).max(50),
    maxCredits: z.number().int().min(0).max(50).default(0),
  }),
  z.object({ action: z.literal("cancel"), id: uuid }),
]);
export const GET = (req: Request) =>
  handle(async () => {
    const w = await requireWorkspace(),
      db = service(),
      params = new URL(req.url).searchParams;
    const plan = checked(
      await db
        .from("agency_resource_limits")
        .select("bulk_limit,monthly_prechecks,daily_contact_checks")
        .eq("plan_id", w.plan)
        .maybeSingle(),
    );
    const cap = plan?.bulk_limit || 0;
    if (!cap) return ok({ cap, batches: [], items: [], candidates: [] });
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(params.get("page") || "1");
    if (params.get("view") === "candidates") {
      const filter = z
        .enum(["name", "industry", "location"])
        .parse(params.get("field") || "name");
      const term = z
        .string()
        .trim()
        .max(100)
        .parse(params.get("q") || "");
      let query = db
        .from("prospects")
        .select("id,name,score,industry,location")
        .eq("workspace_id", w.id)
        .not("url", "is", null);
      if (term)
        query = query.ilike(
          filter,
          "%" + term.replace(/[\\%_]/g, (c) => "\\" + c) + "%",
        );
      const rows =
        checked(
          await query
            .order("score", { ascending: false, nullsFirst: false })
            .order("name")
            .order("id")
            .range((page - 1) * 50, page * 50),
        ) ?? [];
      return ok({ candidates: rows.slice(0, 50), hasNext: rows.length > 50 });
    }
    const batches =
      checked(
        await db
          .from("pitch_batches")
          .select("id,created_at,cancelled")
          .eq("workspace_id", w.id)
          .order("created_at", { ascending: false })
          .range((page - 1) * 15, page * 15 - 1),
      ) ?? [];
    const id = params.get("id") || batches[0]?.id;
    const [items, usage] = await Promise.all([
      id
        ? db
            .from("pitch_batch_items")
            .select(
              "id,status,enrichment,error,audit_id,proposal_id,redesign_id,prospect_id,screen_url,screen_status,screen_score,screened_at,screen_evidence,prospects(name,score),website_audits(status,updated_at)",
            )
            .eq("workspace_id", w.id)
            .eq("batch_id", uuid.parse(id))
            .order("id")
            .limit(50)
            .then(checked)
        : [],
      db
        .from("pitch_screen_usage")
        .select("checks")
        .eq("workspace_id", w.id)
        .eq("period", new Date().toISOString().slice(0, 7) + "-01")
        .maybeSingle()
        .then(checked),
    ]);
    const unlinked =
      items?.filter((i) => i.status === "review" && !i.audit_id) ?? [];
    const reusable = unlinked.length
      ? (checked(
          await db
            .from("website_audits")
            .select("id,prospect_id,url")
            .eq("workspace_id", w.id)
            .eq("status", "completed")
            .not("result", "is", null)
            .in(
              "prospect_id",
              unlinked.map((i) => i.prospect_id),
            )
            .order("updated_at", { ascending: false })
            .limit(1000),
        ) ?? [])
      : [];
    return ok({
      cap,
      batches,
      items: (items ?? []).map((i) => ({
        ...i,
        reusable_audit_id:
          i.audit_id ||
          reusable.find(
            (a) => a.prospect_id === i.prospect_id && a.url === i.screen_url,
          )?.id ||
          null,
      })),
      selected: id,
      screenAllowance: plan!.monthly_prechecks,
      contactAllowance: plan!.daily_contact_checks,
      remainingScreens: Math.max(
        0,
        plan!.monthly_prechecks - (usage?.checks || 0),
      ),
    });
  });
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace(),
      db = service(),
      input = mutation.parse(await body(req, 8000));
    await limit("pitch-batches:" + w.id, 30, 60);
    const res =
      input.action === "start"
        ? await db.rpc("start_pitch_batch", {
            wid: w.id,
            bid: input.id,
            targets: input.ids,
          })
        : await db.rpc("update_pitch_batch", {
            wid: w.id,
            bid: input.id,
            op: input.action,
            items: "ids" in input ? input.ids : [],
            max_credits: "maxCredits" in input ? input.maxCredits : 0,
          });
    if (res.error?.message === "Bulk packages require agency access")
      throw new HttpError(
        402,
        "Bulk packages require an eligible paid workspace.",
      );
    const reason = res.error?.message;
    if (reason === "Monthly preliminary check limit reached")
      throw new HttpError(
        429,
        "This workspace has used its monthly preliminary checks. Reduce the selection or reuse existing audits.",
      );
    if (
      reason &&
      [
        "Review a completed preliminary screen first",
        "Prospect website changed; start a new screening batch",
        "Approved audit credit estimate exceeded",
      ].includes(reason)
    )
      throw new HttpError(
        409,
        reason + ". Refresh the batch to review the latest estimate.",
      );
    if (
      [
        "Batch cancelled",
        "Invalid batch size",
        "Batch id already used",
      ].includes(res.error?.message || "")
    )
      throw new HttpError(
        409,
        "This batch cannot accept the change. Refresh its selection and try again.",
      );
    const changed = checked(res);
    if (input.action !== "start" && !changed)
      return ok({ id: input.id, changed: false });
    if (
      (input.action === "generate" || input.action === "retry") &&
      input.maxCredits > 0
    )
      scheduleAuditWork();
    const pendingScreen =
      input.action === "start"
        ? checked(
            await db
              .from("pitch_batch_items")
              .select("id")
              .eq("workspace_id", w.id)
              .eq("batch_id", input.id)
              .eq("screen_status", "queued")
              .limit(1),
          )?.length
        : true;
    if (input.action !== "cancel" && pendingScreen) schedulePitchPackages();
    return ok({ id: input.id, changed: true });
  });

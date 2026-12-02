import { z } from "zod";
import {
  handle,
  ok,
  body,
  sameOrigin,
  uuid,
  HttpError,
} from "@/lib/server/http";
import {
  limit,
  requireWorkspace,
  service,
  checked,
} from "@/lib/server/session";
export const GET = (req: Request) =>
  handle(async () => {
    const w = await requireWorkspace(),
      params = new URL(req.url).searchParams;
    await limit("research-list:" + w.id, 150, 60);
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(params.get("page") || 1);
    const q = z
      .string()
      .trim()
      .max(100)
      .parse(params.get("q") || "");
    let query = service()
      .from("prospects")
      .select(
        "id,name,url,status,industry,location,follow_up_at,score,analyzed_at",
      )
      .eq("workspace_id", w.id);
    if (q)
      query = query.ilike(
        "name",
        "%" + q.replace(/[\\%_]/g, (value) => "\\" + value) + "%",
      );
    return ok({
      items: checked(
        await query
          .order("name")
          .order("id")
          .range((page - 1) * 40, page * 40 - 1),
      ),
      page,
    });
  });
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace();
    await limit("research-tags:" + w.id, 30, 60);
    const data = await body(req, 12500);
    const saved = z
      .object({
        action: z.literal("research-saved"),
        listing: z.string().min(1).max(260),
      })
      .strict()
      .safeParse(data);
    if (saved.success) {
      const id = checked(
        await service().rpc("research_saved_business", {
          wid: w.id,
          listing: saved.data.listing,
        }),
      );
      return ok({ id });
    }
    if (w.plan === "free")
      throw new HttpError(402, "Bulk tagging requires paid access.");
    const { ids, tag } = z
      .object({
        ids: z.array(uuid).min(1).max(100),
        tag: z.string().trim().min(1).max(80),
      })
      .parse(data);
    checked(
      await service().rpc("add_research_tag", {
        wid: w.id,
        prospect_ids: [...new Set(ids)],
        tag,
      }),
    );
    return ok({ saved: true });
  });

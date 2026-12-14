import { body, handle, ok, sameOrigin, uuid } from "@/lib/server/http";
import { z } from "zod";
import { requireWorkspace, limit } from "@/lib/server/session";
import {
  prospectProfile,
  suggestedComparison,
  mutateResearch,
  exportContacts,
} from "@/lib/research/profile";

type Context = { params: Promise<{ id: string }> };
export const GET = (request: Request, ctx: Context) =>
  handle(async () => {
    const w = await requireWorkspace(),
      id = uuid.parse((await ctx.params).id);
    await limit("research-read:" + w.id, 150, 60);
    if (new URL(request.url).searchParams.get("export") === "contacts")
      return exportContacts(w.id, id);
    if (new URL(request.url).searchParams.has("comparison")) return ok(await suggestedComparison(w, id));
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(new URL(request.url).searchParams.get("page") || 1);
    return ok(await prospectProfile(w, id, page));
  });
export const POST = (request: Request, ctx: Context) =>
  handle(async () => {
    sameOrigin(request);
    const w = await requireWorkspace(),
      id = uuid.parse((await ctx.params).id);
    await limit("prospect-research:" + w.id, 60, 60);
    return ok(await mutateResearch(w, id, await body(request, 16000)));
  });

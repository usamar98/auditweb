import { z } from "zod";
import { body, handle, ok, sameOrigin } from "@/lib/server/http";
import { limit, requireWorkspace } from "@/lib/server/session";
import {
  parseFilters,
  radarAction,
  radarCatalog,
  requireRadar,
} from "@/lib/server/radar";

export const runtime = "nodejs";
export const GET = (req: Request) =>
  handle(async () => {
    const w = await requireWorkspace();
    requireRadar(w);
    await limit("radar-read:" + w.id, 120, 60);
    const q = new URL(req.url).searchParams;
    return ok(
      await radarCatalog(
        w,
        parseFilters(q.get("filters")),
        z.coerce
          .number()
          .int()
          .min(1)
          .max(500)
          .parse(q.get("page") || 1),
      ),
    );
  });
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace();
    requireRadar(w);
    await limit("radar-edit:" + w.id, 50, 60);
    return ok(await radarAction(w, await body(req)));
  });

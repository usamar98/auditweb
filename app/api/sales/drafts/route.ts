import { body, handle, ok, sameOrigin, uuid } from "@/lib/server/http";
import {
  checked,
  requireWorkspace,
  required,
  service,
  limit,
} from "@/lib/server/session";
import { z } from "zod";
export const GET = (request: Request) =>
  handle(async () => {
    const w = await requireWorkspace(),
      id = uuid.parse(new URL(request.url).searchParams.get("auditId"));
    return ok(
      checked(
        await service()
          .from("outreach_drafts")
          .select("id,format,tone,body,created_at")
          .eq("workspace_id", w.id)
          .eq("audit_id", id)
          .order("created_at", { ascending: false })
          .limit(50),
      ),
    );
  });
export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const w = await requireWorkspace();
    const input = z
      .object({ id: uuid, draft: z.string().trim().min(1).max(20000) })
      .parse(await body(request, 80000));
    await limit("outreach-edit:" + w.id, 60, 60);
    required(
      await service()
        .from("outreach_drafts")
        .update({ body: input.draft })
        .eq("workspace_id", w.id)
        .eq("id", input.id)
        .select("id")
        .maybeSingle(),
    );
    return ok({ saved: true });
  });

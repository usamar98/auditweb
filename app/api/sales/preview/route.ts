import { z } from "zod";
import {
  appUrl,
  body,
  handle,
  hashToken,
  newToken,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import {
  limit,
  requireWorkspace,
  required,
  service,
} from "@/lib/server/session";
export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const w = await requireWorkspace();
    await limit("concept-sharing:" + w.id, 30, 60);
    const { id, action } = z
      .object({ id: uuid, action: z.enum(["share", "revoke"]) })
      .strict()
      .parse(await body(request, 1024));
    const token = action === "share" ? newToken() : null;
    required(
      await service()
        .from("redesign_projects")
        .update({ preview_token_hash: token ? hashToken(token) : null })
        .eq("workspace_id", w.id)
        .eq("id", id)
        .select("id")
        .maybeSingle(),
    );
    return ok({ url: token ? appUrl() + "/concept/" + token : null });
  });

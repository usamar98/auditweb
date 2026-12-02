import { body, handle, ok, sameOrigin } from "@/lib/server/http";
import { limit, requireWorkspace } from "@/lib/server/session";
import { saveAdvertiser } from "@/lib/server/ad-search";

export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const workspace = await requireWorkspace();
    await limit("save-ad:" + workspace.id, 30, 60);
    return ok(await saveAdvertiser(workspace, await body(request, 70_000)));
  });

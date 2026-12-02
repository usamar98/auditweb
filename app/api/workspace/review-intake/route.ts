import { z } from "zod";
import { readInbox } from "@/lib/server/discovery-intake";
import { body, handle, ok, sameOrigin, uuid } from "@/lib/server/http";
import {
  checked,
  limit,
  requireWorkspace,
  service,
} from "@/lib/server/session";

export function GET(request: Request) {
  return handle(async () => {
    const workspace = await requireWorkspace();
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(1000000)
      .parse(new URL(request.url).searchParams.get("page") || 0);
    return ok(await readInbox(workspace.id, page));
  });
}

const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enable") }),
  z.object({ action: z.literal("disable"), token: uuid }),
  z.object({ action: z.literal("accept"), id: uuid }),
]);

export function POST(request: Request) {
  return handle(async () => {
    sameOrigin(request);
    const workspace = await requireWorkspace();
    const input = change.parse(await body(request, 1024));
    await limit("review-settings:" + workspace.id, 60, 60);
    const db = service();
    if (input.action === "enable") {
      checked(
        await db
          .from("discovery_intake_links")
          .upsert(
            { workspace_id: workspace.id },
            { onConflict: "workspace_id", ignoreDuplicates: true },
          ),
      );
    } else if (input.action === "disable") {
      checked(
        await db
          .from("discovery_intake_links")
          .delete()
          .eq("workspace_id", workspace.id)
          .eq("token", input.token),
      );
    } else {
      const id = checked(
        await db.rpc("accept_discovery_review", {
          wid: workspace.id,
          request_id: input.id,
        }),
      );
      return ok({ prospectId: id });
    }
    return ok({ saved: true });
  });
}

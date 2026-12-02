import { z } from "zod";
import { templates } from "@/lib/sales/types";
import { body, handle, ok, sameOrigin } from "@/lib/server/http";
import {
  checked,
  requireWorkspace,
  service,
  limit,
} from "@/lib/server/session";
export const GET = () =>
  handle(async () => {
    const w = await requireWorkspace();
    return ok(
      checked(
        await service()
          .from("proposal_service_templates")
          .select("template,scope,deliverables")
          .eq("workspace_id", w.id),
      ),
    );
  });
export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const w = await requireWorkspace();
    await limit("proposal-templates:" + w.id, 30, 60);
    const values = z
      .object({
        template: z.enum(templates),
        scope: z.string().trim().max(6000),
        deliverables: z.string().trim().max(6000),
      })
      .strict()
      .parse(await body(request, 30000));
    checked(
      await service()
        .from("proposal_service_templates")
        .upsert(
          { workspace_id: w.id, ...values },
          { onConflict: "workspace_id,template" },
        ),
    );
    return ok({ saved: true });
  });

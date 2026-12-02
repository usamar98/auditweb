import { z } from "zod";
import {
  body,
  handle,
  HttpError,
  ok,
  sameOrigin,
  textField,
  uuid,
} from "@/lib/server/http";
import { limit, requireWorkspace } from "@/lib/server/session";
import { auditDetail } from "@/lib/server/records";
import { makeRedesign } from "@/lib/intelligence/generate";
export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const w = await requireWorkspace();
    const { auditId, ...brief } = z
      .object({
        auditId: uuid,
        direction: z.enum(["inquiry", "services"]),
        audience: textField,
        conversion: textField,
        service: textField,
      })
      .strict()
      .parse(await body(request, 5000));
    await limit("concept-directions:" + w.id, 30, 60);
    const { audit, prospect } = await auditDetail(w.id, auditId);
    if (!audit.result)
      throw new HttpError(409, "Complete the website audit first.");
    return ok(
      makeRedesign({
        audit: audit.result,
        businessName: prospect.name,
        industry: prospect.industry,
        location: prospect.location,
        brandColor: audit.result.raw?.brandColor,
        ...brief,
      }),
    );
  });

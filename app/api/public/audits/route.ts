import { z } from "zod";
import {
  ok,
  handle,
  body,
  urlField,
  hashToken,
  newToken,
  networkKey,
  sameOrigin,
} from "@/lib/server/http";
import { checked, limit, service } from "@/lib/server/session";
import { scheduleAuditWork } from "@/lib/server/audit-dispatch";
export const maxDuration = 240;
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const input = z
      .object({
        url: urlField,
        kind: z.enum(["website-audit","landing-page-grader","website-redesign-checker"]).default("website-audit"),
      })
      .parse(await body(req, 4096));
    await limit("public:" + networkKey(req), 3, 86400);
    await limit(
      "public:daily",
      Number(process.env.PUBLIC_AUDITS_PER_DAY) || 50,
      86400,
    );
    const token = newToken();
    checked(
      await service().rpc("queue_audit", {
        wid: null,
        pid: null,
        target: input.url,
        token: hashToken(token),
        tool: input.kind,
      }),
    );
    scheduleAuditWork();
    return ok({ token, status: "queued" }, 202);
  });

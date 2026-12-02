import { z } from "zod";
import { body, handle, networkKey, ok, sameOrigin } from "@/lib/server/http";
import { limit } from "@/lib/server/session";
import { shareRecord } from "@/lib/server/records";
import { recordResponse } from "@/lib/sales/terms-server";
const input = z
  .object({
    revision: z.string().regex(/^[a-f0-9]{32}$/),
    decision: z.enum(["accepted", "declined"]),
    packageName: z.string().trim().min(1).max(64).nullable(),
    confirmed: z.literal(true),
  })
  .strict();
export const POST = (
  request: Request,
  context: { params: Promise<{ token: string }> },
) =>
  handle(async () => {
    sameOrigin(request);
    const { token } = await context.params;
    const link = await shareRecord(token);
    await limit(
      "proposal-response:" + link.proposal_id + ":" + networkKey(request),
      12,
      3600,
    );
    const data = input.parse(await body(request, 2048));
    return ok(
      await recordResponse(
        link.workspace_id,
        link.proposal_id,
        token,
        data.revision,
        data.decision,
        data.packageName,
      ),
    );
  });

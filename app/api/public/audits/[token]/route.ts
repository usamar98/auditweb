import { publicReport } from "@/lib/public-report";
import { ok, handle, HttpError, hashToken } from "@/lib/server/http";
import { checked, service } from "@/lib/server/session";
export const GET = (
  _req: Request,
  ctx: { params: Promise<{ token: string }> },
) =>
  handle(async () => {
    const { token } = await ctx.params;
    if (!/^[\w-]{43}$/.test(token))
      throw new HttpError(404, "Audit not found.");
    const a = checked(
      await service()
        .from("website_audits")
        .select("url,status,error,result,kind")
        .eq("token_hash", hashToken(token))
        .is("workspace_id", null)
        .gt("created_at", new Date(Date.now() - 86400000).toISOString())
        .maybeSingle(),
    );
    if (!a) throw new HttpError(404, "Audit expired or unavailable.");
    return ok({
      url: a.url,
      status: a.status,
      error: a.error,
      result: a.result ? publicReport(a.result, a.kind) : null,
    });
  });

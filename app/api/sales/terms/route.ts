import {
  body,
  handle,
  sameOrigin,
  ok,
  uuid,
  HttpError,
} from "@/lib/server/http";
import {
  requireWorkspace,
  service,
  required,
  checked,
  limit,
} from "@/lib/server/session";
import { salesTermsInput } from "@/lib/sales/terms-server";

export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const w = await requireWorkspace();
    if (w.plan === "free")
      throw new HttpError(
        402,
        "Client responses and service packages require paid access.",
      );
    await limit("proposal-commercial:" + w.id, 60, 60);
    const { id, reviewed, ...terms } = salesTermsInput.parse(
      await body(request, 18000),
    );
    void reviewed;
    required(
      await service()
        .from("proposals")
        .update({ sales_terms: terms })
        .eq("workspace_id", w.id)
        .eq("id", id)
        .select("id")
        .maybeSingle(),
    );
    return ok({ saved: true });
  });
export const GET = (request: Request) =>
  handle(async () => {
    const w = await requireWorkspace();
    const id = uuid.parse(new URL(request.url).searchParams.get("id"));
    required(
      await service()
        .from("proposals")
        .select("id")
        .eq("workspace_id", w.id)
        .eq("id", id)
        .maybeSingle(),
    );
    return ok(
      checked(
        await service()
          .from("proposal_responses")
          .select("revision,decision,package_name,agreed_terms,created_at")
          .eq("workspace_id", w.id)
          .eq("proposal_id", id)
          .order("created_at", { ascending: false })
          .limit(20),
      ),
    );
  });

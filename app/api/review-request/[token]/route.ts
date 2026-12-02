import { reviewRequest } from "@/lib/server/discovery-intake";
import {
  body,
  handle,
  HttpError,
  networkKey,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import { checked, limit, service } from "@/lib/server/session";

export function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  return handle(async () => {
    sameOrigin(request);
    const { token } = await context.params;
    if (!uuid.safeParse(token).success)
      throw new HttpError(404, "This review link is unavailable.");
    const data = reviewRequest.parse(await body(request, 8192));
    await limit("review-intake:network:" + networkKey(request), 10, 3600);
    const db = service();
    const active = checked(
      await db
        .from("discovery_intake_links")
        .select("workspace_id")
        .eq("token", token)
        .maybeSingle(),
    );
    if (!active) throw new HttpError(404, "This review link is unavailable.");
    await limit("review-intake:workspace:" + active.workspace_id, 60, 86400);
    checked(
      await db.rpc("submit_discovery_review", {
        link_token: token,
        business_name: data.business,
        site_url: data.website,
        contact_email: data.email,
        consent_given: data.consent,
      }),
    );
    return ok({ received: true }, 202);
  });
}

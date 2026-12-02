import { z } from "zod";
import { HttpError, urlField, uuid } from "./http";
import { checked, service, signedMedia } from "./session";

export const reviewRequest = z.object({
  business: z.string().trim().min(1).max(120),
  website: urlField.pipe(z.string().max(2048)),
  email: z.string().trim().email().max(254).toLowerCase(),
  consent: z.literal(true, {
    error: "Please agree to the review and follow-up.",
  }),
});

export async function publicReviewBrand(token: string) {
  if (!uuid.safeParse(token).success) return null;
  const db = service();
  const link = checked(
    await db
      .from("discovery_intake_links")
      .select("workspace_id")
      .eq("token", token)
      .maybeSingle(),
  );
  if (!link) return null;
  const [brandResult, workspaceResult] = await Promise.all([
    db
      .from("agency_branding")
      .select("name,color,logo_path")
      .eq("workspace_id", link.workspace_id)
      .maybeSingle(),
    db.from("workspaces").select("name").eq("id", link.workspace_id).single(),
  ]);
  const brand = checked(brandResult);
  const workspace = checked(workspaceResult);
  const logo = brand?.logo_path;
  return {
    name: brand?.name?.trim() || workspace?.name || "Your agency",
    color: /^#[a-f0-9]{6}$/i.test(brand?.color || "")
      ? brand!.color
      : "#0c6b51",
    logo: logo?.startsWith(link.workspace_id + "/logo.")
      ? await signedMedia(logo)
      : null,
  };
}

export async function readInbox(workspace: string, page: number) {
  const size = 20;
  const db = service();
  const [link, requests] = await Promise.all([
    db
      .from("discovery_intake_links")
      .select("token")
      .eq("workspace_id", workspace)
      .maybeSingle(),
    db
      .from("discovery_intake_requests")
      .select("id,business_name,email,url,created_at,prospect_id")
      .eq("workspace_id", workspace)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(page * size, (page + 1) * size),
  ]);
  if (link.error?.code === "PGRST205" || requests.error?.code === "PGRST205")
    throw new HttpError(
      503,
      "Apply the discovery review intake database migration to enable your inbox.",
    );
  const stored = checked(link);
  const rows = checked(requests) || [];
  return {
    token: stored?.token || null,
    requests: rows.slice(0, size),
    hasMore: rows.length > size,
  };
}

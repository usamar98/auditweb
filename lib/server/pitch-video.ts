import { pitchStoryboard } from "@/lib/agency/video-story";
import { auditDetail, branding } from "./records";
import { hashToken, HttpError } from "./http";
import { checked, service, type Workspace } from "./session";

export const videoBucket = "pitch-videos";
export const maxClipSize = 3_800_000;
export const voiceConfigured = () =>
  !!(process.env.PITCH_TTS_API_KEY && process.env.PITCH_TTS_MODEL);
export async function signedClip(path: string | null, download = false) {
  if (!path) return null;
  const { data, error } = await service()
    .storage.from(videoBucket)
    .createSignedUrl(
      path,
      120,
      download ? { download: "proposal-pitch.webm" } : undefined,
    );
  if (error || !data)
    throw new HttpError(503, "The video is temporarily unavailable.");
  return data.signedUrl;
}
export async function videoProject(w: Workspace, id: string) {
  const db = service();
  const [detail, brand, design, clip, limits, usage] = await Promise.all([
    auditDetail(w.id, id),
    branding(w.id),
    db
      .from("redesign_projects")
      .select("content,updated_at")
      .eq("workspace_id", w.id)
      .eq("audit_id", id)
      .maybeSingle()
      .then(checked),
    db
      .from("pitch_clips")
      .select("asset,fingerprint")
      .eq("workspace_id", w.id)
      .eq("audit_id", id)
      .maybeSingle()
      .then(checked),
    db
      .from("agency_resource_limits")
      .select("monthly_videos")
      .eq("plan_id", w.plan)
      .maybeSingle()
      .then(checked),
    db
      .from("pitch_clip_usage")
      .select("attempts")
      .eq("workspace_id", w.id)
      .eq("period", new Date().toISOString().slice(0, 7) + "-01")
      .maybeSingle()
      .then(checked),
  ]);
  const finding = detail.audit.result?.findings?.[0];
  const story =
    detail.screenshot && design?.content && finding
      ? pitchStoryboard({
          business: detail.prospect.name,
          agency: brand.name || w.name,
          design: design.content,
          finding,
        })
      : null;
  const digest = story
    ? hashToken(
        JSON.stringify([
          "video-v1",
          story,
          detail.audit.screenshot_path,
          design?.updated_at,
        ]),
      )
    : null;
  return {
    story,
    digest,
    screenshot: detail.screenshot,
    url: await signedClip(clip?.asset ?? null),
    fingerprint: clip?.fingerprint ?? null,
    limit: limits?.monthly_videos ?? 0,
    used: usage?.attempts ?? 0,
    voice: voiceConfigured(),
  };
}

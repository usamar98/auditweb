import { z } from "zod";
import {
  body,
  handle,
  HttpError,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import {
  checked,
  limit,
  requireWorkspace,
  service,
} from "@/lib/server/session";
import {
  maxClipSize,
  signedClip,
  videoProject,
} from "@/lib/server/pitch-video";
import { persistClip } from "@/lib/server/pitch-video-files";
const edit = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reserve"),
    id: uuid,
    voice: z.boolean(),
    regenerate: z.boolean(),
  }),
  z.object({ action: z.enum(["voice", "abandon"]), id: uuid, ticket: uuid }),
]);
export const maxDuration = 60;
export const GET = (req: Request) =>
  handle(async () => {
    const w = await requireWorkspace(),
      p = new URL(req.url).searchParams,
      id = uuid.parse(p.get("id"));
    if (p.get("download") === "1") {
      const row = checked(
        await service()
          .from("pitch_clips")
          .select("asset")
          .eq("audit_id", id)
          .eq("workspace_id", w.id)
          .maybeSingle(),
      );
      const url = await signedClip(row?.asset ?? null, true);
      if (!url) throw new HttpError(404, "Video not found.");
      return new Response(null, {
        status: 302,
        headers: { Location: url, "Cache-Control": "private, no-store" },
      });
    }
    return ok(await videoProject(w, id));
  });
export const POST = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace(),
      db = service(),
      b = edit.parse(await body(req, 4000));
    await limit("video:" + w.id, 60, 60);
    if (b.action === "abandon") {
      checked(
        await db.rpc("abandon_pitch_video", {
          wid: w.id,
          aid: b.id,
          ticket_id: b.ticket,
        }),
      );
      return ok({ cancelled: true });
    }
    const project = await videoProject(w, b.id);
    if (!project.story || !project.digest)
      throw new HttpError(
        409,
        "Complete an audit with a screenshot and a finding, then save a redesign.",
      );
    if (b.action === "reserve") {
      if (b.voice && !project.voice)
        throw new HttpError(503, "Narration needs provider configuration.");
      const result = await db.rpc("reserve_pitch_video", {
        wid: w.id,
        aid: b.id,
        digest: project.digest + (b.voice ? "-voice" : "-silent"),
        force_render: b.regenerate,
      });
      if (result.error?.message === "Monthly video render limit reached")
        throw new HttpError(402, result.error.message);
      if (result.error?.message === "A render is already in progress")
        throw new HttpError(
          409,
          "Another render is in progress. Try again in five minutes.",
        );
      return ok({
        ...checked(result),
        story: project.story,
        screenshot: project.screenshot,
        url: project.url,
      });
    }
    if (!project.voice)
      throw new HttpError(503, "Narration needs provider configuration.");
    const grant = checked(
      await db
        .from("pitch_clips")
        .update({ voice_claimed: true })
        .eq("audit_id", b.id)
        .eq("workspace_id", w.id)
        .eq("ticket", b.ticket)
        .eq("pending_hash", project.digest + "-voice")
        .eq("voice_claimed", false)
        .gt("expires_at", new Date().toISOString())
        .select("audit_id")
        .maybeSingle(),
    );
    if (!grant)
      throw new HttpError(
        409,
        "Narration has expired or was already generated.",
      );
    const audio = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(35000),
      headers: {
        Authorization: "Bearer " + process.env.PITCH_TTS_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.PITCH_TTS_MODEL,
        voice: "alloy",
        input: project.story.script,
        response_format: "mp3",
      }),
    });
    if (!audio.ok)
      throw new HttpError(
        502,
        "The narration provider could not complete this render.",
      );
    return new Response(audio.body, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, no-store",
      },
    });
  });
export const PUT = (req: Request) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace(),
      p = new URL(req.url).searchParams,
      id = uuid.parse(p.get("id")),
      ticket = uuid.parse(p.get("ticket"));
    await limit("video-upload:" + w.id, 15, 60);
    const length = Number(req.headers.get("content-length"));
    if (
      !Number.isInteger(length) ||
      length < 16 ||
      length > maxClipSize ||
      req.headers.get("content-type")?.split(";")[0] !== "video/webm"
    )
      throw new HttpError(413, "Send a WebM recording under 3.8 MB.");
    const reader = req.body?.getReader();
    if (!reader) throw new HttpError(400, "Missing video.");
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > length) {
        await reader.cancel();
        throw new HttpError(413, "Video size exceeds the declared limit.");
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    if (
      received !== length ||
      !bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) ||
      !bytes.subarray(0, 256).includes(Buffer.from("webm"))
    )
      throw new HttpError(415, "Invalid WebM recording.");
    await persistClip(w.id, id, ticket, bytes);
    return ok({ saved: true });
  });

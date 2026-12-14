"use client";
import { LeadLink as Link } from "./lead-navigation";
import { useEffect, useRef, useState } from "react";
import type { PitchStoryboard } from "@/lib/agency/video-story";
import { api } from "./client";
import { Field, Heading, Loading, Panel, useResource, useTask } from "./ui";
import { useWorkspace } from "./shell";
import {
  ClipUploadError,
  uploadRenderedClip,
  type RenderedClip,
} from "@/lib/agency/video-upload";

type Project = {
  story: PitchStoryboard | null;
  screenshot: string | null;
  url: string | null;
  limit: number;
  used: number;
  voice: boolean;
};
function VideoEditor({ id }: { id: string }) {
  const view = useResource<Project>("/api/workspace/pitch-video?id=" + id),
    task = useTask();
  const controller = useRef<AbortController | null>(null);
  const openTicket = useRef<string | null>(null);
  const [pending, setPending] = useState<RenderedClip | null>(null),
    [blocked, setBlocked] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0),
    [voice, setVoice] = useState(false),
    [force, setForce] = useState(false);
  useEffect(
    () => () => {
      controller.current?.abort();
      const ticket = openTicket.current;
      if (ticket)
        void fetch("/api/workspace/pitch-video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "abandon", id, ticket }),
          keepalive: true,
        }).catch(() => {});
    },
    [id],
  );
  if (!view.data) return <Loading error={view.error} retry={view.reload} />;
  const project = view.data;
  async function upload(file: RenderedClip, abort: AbortController) {
    try {
      await uploadRenderedClip(file, abort.signal, setAttempt);
      openTicket.current = null;
      setPending(null);
      return "Video ready. Enable the video section in a proposal to share it.";
    } catch (error) {
      if (abort.signal.aborted)
        throw new Error(
          "Upload paused. The recording is available to retry in this tab.",
        );
      if (error instanceof ClipUploadError && error.permanent) setBlocked(true);
      throw error;
    } finally {
      setAttempt(0);
      view.reload();
    }
  }
  async function retryUpload() {
    if (!pending) return;
    const abort = new AbortController();
    controller.current = abort;
    try {
      return await upload(pending, abort);
    } finally {
      controller.current = null;
    }
  }
  async function discard() {
    if (!pending) return;
    await api("/api/workspace/pitch-video", {
      action: "abandon",
      id,
      ticket: pending.ticket,
    });
    openTicket.current = null;
    setPending(null);
    setBlocked(false);
    view.reload();
    return "Recording discarded from this tab.";
  }
  async function render() {
    if (!project.story || !project.screenshot) return;
    const abort = new AbortController();
    controller.current = abort;
    setProgress(0);
    let ticket: string | undefined;
    let captured = false;
    try {
      if (
        typeof MediaRecorder === "undefined" ||
        !MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
      )
        throw new Error(
          "Use a desktop browser with WebM recording support, such as Chrome or Edge.",
        );
      const r = await api<{
        ticket?: string;
        cached: boolean;
        story: PitchStoryboard;
        screenshot: string;
        expiresAt: string;
      }>(
        "/api/workspace/pitch-video",
        { action: "reserve", id, voice, regenerate: force },
        abort.signal,
      );
      if (r.cached) {
        view.reload();
        return "The saved video matches this version.";
      }
      ticket = r.ticket;
      if (!ticket) throw new Error("Render reservation unavailable.");
      openTicket.current = ticket;
      let narration: Blob | null = null;
      if (voice) {
        const response = await fetch("/api/workspace/pitch-video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "voice", id, ticket }),
          signal: abort.signal,
        });
        if (!response.ok)
          throw new Error(
            "Narration failed. Check the voice provider or render with captions only.",
          );
        narration = await response.blob();
      }
      const { renderPitchVideo } = await import("./render-pitch-video");
      const blob = await renderPitchVideo(
        r.story,
        r.screenshot,
        narration,
        setProgress,
        abort.signal,
      );
      const file = { id, ticket, expiresAt: r.expiresAt, blob };
      captured = true;
      setPending(file);
      setBlocked(false);
      return await upload(file, abort);
    } finally {
      if (ticket && !captured) {
        await api("/api/workspace/pitch-video", {
          action: "abandon",
          id,
          ticket,
        }).catch(() => {});
        openTicket.current = null;
      }
      controller.current = null;
      setProgress(0);
      if (!captured) view.reload();
    }
  }
  return (
    <>
      <Panel title="Video pitch">
        {project.url && (
          <>
            <video
              src={project.url}
              controls
              playsInline
              style={{ width: "100%", maxWidth: 720 }}
            />
            <p>
              <a
                className="wk-secondary"
                href={"/api/workspace/pitch-video?id=" + id + "&download=1"}
              >
                Download WebM
              </a>
            </p>
          </>
        )}
        {pending && (
          <div className="wk-form" aria-label="Recorded video upload">
            <p aria-live="polite">
              {attempt
                ? "Uploading recording · attempt " + attempt + " of 3"
                : blocked
                  ? "Download your recording before discarding this reservation."
                  : "This recording is held in this tab. Retry the upload or download a copy before leaving."}
            </p>
            <div className="wk-inline">
              {!task.busy && !blocked && (
                <button
                  className="wk-primary"
                  onClick={() => void task.run(retryUpload)}
                >
                  Retry upload
                </button>
              )}
              {task.busy && (
                <button
                  className="wk-secondary"
                  onClick={() => controller.current?.abort()}
                >
                  Pause upload
                </button>
              )}
              <button
                className="wk-secondary"
                onClick={() => {
                  const href = URL.createObjectURL(pending.blob);
                  const a = document.createElement("a");
                  a.href = href;
                  a.download = "proposal-pitch.webm";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(href), 30000);
                }}
              >
                Download recording
              </button>
              {!task.busy && (
                <button
                  className="wk-secondary"
                  onClick={() => void task.run(discard)}
                >
                  Discard recording
                </button>
              )}
            </div>
          </div>
        )}
        {pending ? null : !project.story ? (
          <p>
            A completed audit with a captured screenshot, an observed finding
            and a saved redesign is required.{" "}
            <Link href={"/dashboard/audits/" + id}>Open audit</Link>
          </p>
        ) : (
          <>
            <p>
              {project.story.business} · {project.story.agency}
            </p>
            <p>{project.story.script}</p>
            <p>
              One new recording uses one monthly render attempt and zero audit
              credits. {project.used} of {project.limit} attempts used this
              month. Matching saved videos can be reused.
            </p>
            {project.voice && (
              <label className="wk-check">
                <input
                  type="checkbox"
                  checked={voice}
                  onChange={(e) => setVoice(e.target.checked)}
                />
                Add AI-generated narration. The script will be sent to the
                configured speech provider.
              </label>
            )}
            {project.url && (
              <label className="wk-check">
                <input
                  type="checkbox"
                  checked={force}
                  onChange={(e) => setForce(e.target.checked)}
                />
                Generate a fresh recording
              </label>
            )}
            <div className="wk-inline">
              <button
                className="wk-primary"
                disabled={task.busy || (!project.url && project.limit === 0)}
                onClick={() => void task.run(render)}
              >
                Prepare video
              </button>
              {task.busy && (
                <>
                  <button
                    className="wk-secondary"
                    onClick={() => controller.current?.abort()}
                  >
                    Cancel render
                  </button>
                  <progress
                    aria-label="Video rendering"
                    max={100}
                    value={progress}
                  />
                  <span>{Math.round(progress)}%</span>
                </>
              )}
            </div>
          </>
        )}
        {task.feedback}
      </Panel>
    </>
  );
}
export function PitchVideos({ initial }: { initial: string }) {
  const { data } = useWorkspace(),
    audits = data.audits.filter((x) => x.status === "completed");
  const [id, setId] = useState(initial || audits[0]?.id || "");
  return (
    <>
      <Heading
        title="Video pitches"
        description="Show a real website capture, an observed issue and your proposed concept in a short, captioned presentation."
      />
      <Panel title="Choose an audit">
        <Field label="Completed audit">
          <select value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Select an audit</option>
            {initial && !audits.some((a) => a.id === initial) && (
              <option value={initial}>Selected audit</option>
            )}
            {audits.map((a) => (
              <option key={a.id} value={a.id}>
                {data.prospects.find((p) => p.id === a.prospect_id)?.name ||
                  a.url}{" "}
                · {new Date(a.created_at).toLocaleDateString()}
              </option>
            ))}
          </select>
        </Field>
      </Panel>
      {id ? (
        <VideoEditor key={id} id={id} />
      ) : (
        <p>
          <Link href="/dashboard/audits/new">Audit a website</Link> to prepare a
          pitch.
        </p>
      )}
    </>
  );
}

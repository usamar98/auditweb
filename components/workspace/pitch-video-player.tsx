"use client";
import { useState } from "react";
import { api } from "./client";
import { useTask } from "./ui";
export function ProposalVideoPlayer({
  token,
  onPlay,
}: {
  token: string;
  onPlay?: () => void;
}) {
  const [clip, setClip] = useState<{ url: string; narrated: boolean } | null>(
      null,
    ),
    task = useTask();
  const load = () =>
    task.run(async () => {
      setClip(
        await api<{ url: string; narrated: boolean }>(
          "/api/pitch-video/" + encodeURIComponent(token),
        ),
      );
    });
  return (
    <div>
      {clip ? (
        <>
          {clip.narrated && (
            <p>This presentation uses an AI-generated voice.</p>
          )}
          <video
            controls
            playsInline
            src={clip.url}
            style={{ width: "100%", maxWidth: 760 }}
            onPlay={onPlay}
            onError={() => setClip(null)}
            aria-label="Personalized proposal video"
          />
        </>
      ) : (
        <button
          className="wk-secondary"
          disabled={task.busy}
          onClick={() => void load()}
        >
          Load video pitch
        </button>
      )}
      {task.feedback}
    </div>
  );
}

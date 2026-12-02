import type { PitchStoryboard } from "@/lib/agency/video-story";

const width = 960,
  height = 540,
  framesPerSecond = 15,
  maxOutput = 3.6 * 1024 * 1024;
const ink = "#142d23",
  cream = "#f5f5ed",
  muted = "#486456";
type Drawing = CanvasRenderingContext2D;

function words(
  ctx: Drawing,
  value: string,
  x: number,
  y: number,
  max: number,
  size: number,
  lines: number,
  color = ink,
  bold = false,
) {
  ctx.font = (bold ? "600 " : "400 ") + size + "px Arial, sans-serif";
  ctx.fillStyle = color;
  const parts = value.trim().split(/\s+/).slice(0, 300),
    rows: string[] = [];
  let line = "";
  for (const word of parts) {
    const candidate = line ? line + " " + word : word;
    if (ctx.measureText(candidate).width <= max || !line) {
      line = candidate;
      continue;
    }
    rows.push(line);
    line = word;
  }
  if (line) rows.push(line);
  rows.slice(0, lines).forEach((raw, index) => {
    let text = raw;
    const clipped =
      (index === lines - 1 && rows.length > lines) ||
      ctx.measureText(text).width > max;
    if (clipped) {
      while (text && ctx.measureText(text + "…").width > max)
        text = text.slice(0, -1);
      text = text.trimEnd() + "…";
    }
    ctx.fillText(text, x, y + index * size * 1.22, max);
  });
}

function card(
  ctx: Drawing,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  r = 15,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function website(
  ctx: Drawing,
  img: ImageBitmap,
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
) {
  card(ctx, x, y, w, h, "#fff");
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 12);
  ctx.clip();
  const sourceHeight = Math.min(img.height, img.width * 1.45);
  const scale = Math.min((w - 8) / img.width, (h - 8) / sourceHeight);
  const sw = img.width * scale,
    sh = sourceHeight * scale;
  const top =
    Math.min(img.height - sourceHeight, Math.max(0, img.width * 0.12)) *
    progress;
  ctx.drawImage(
    img,
    0,
    top,
    img.width,
    sourceHeight,
    x + (w - sw) / 2,
    y + (h - sh) / 2,
    sw,
    sh,
  );
  ctx.restore();
}

function concept(
  ctx: Drawing,
  s: PitchStoryboard,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const accent = /^#[\da-f]{6}$/i.test(s.color) ? s.color : "#28593f";
  card(ctx, x, y, w, h, "#fff");
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 420, h / 316);
  card(ctx, 16, 16, 388, 4, accent, 2);
  words(ctx, s.business, 22, 48, 370, 15, 1, muted, true);
  words(ctx, s.headline, 22, 88, 370, 26, 2, ink, true);
  words(ctx, s.description, 22, 158, 370, 16, 3);
  card(ctx, 22, 221, 274, 37, "#193d2e", 8);
  words(ctx, s.cta, 34, 245, 250, 15, 1, "#fff", true);
  words(ctx, s.services.slice(0, 2).join("  ·  "), 22, 290, 366, 14, 1, muted);
  ctx.restore();
}

function frame(ctx: Drawing, img: ImageBitmap, s: PitchStoryboard, t: number) {
  ctx.fillStyle = cream;
  ctx.fillRect(0, 0, width, height);
  const cuts = [0, 0.18, 0.39, 0.63, 0.83, 1];
  let scene = cuts.findIndex((edge, i) => i > 0 && t < edge) - 1;
  if (scene < 0) scene = 4;
  const part = Math.min(1, (t - cuts[scene]) / (cuts[scene + 1] - cuts[scene]));
  words(ctx, s.agency, 32, 35, 450, 19, 1, ink, true);
  const titles = [
    "Website review",
    "Observed issue",
    "Proposed redesign",
    "Before and after",
    "Suggested next step",
  ];
  words(ctx, titles[scene], 666, 35, 264, 17, 1, muted, true);
  ctx.fillStyle = "#d6e1d5";
  ctx.fillRect(32, 55, 896, 2);
  ctx.save();
  // A short entrance transition keeps cuts readable without obscuring evidence.
  const fade = Math.min(1, part * 17);
  ctx.globalAlpha = 0.45 + 0.55 * fade;
  ctx.translate(0, 7 * (1 - fade));
  if (scene <= 2) {
    if (scene === 2) concept(ctx, s, 32, 92, 450, 345);
    else website(ctx, img, 32, 92, 450, 345, part);
    words(
      ctx,
      scene === 2 ? "DESIGN CONCEPT" : "AUDIT CAPTURE",
      32,
      463,
      450,
      13,
      1,
      muted,
      true,
    );
    words(
      ctx,
      scene === 0
        ? s.business
        : scene === 1
          ? s.finding
          : "The proposed improvement",
      514,
      151,
      403,
      32,
      3,
      ink,
      true,
    );
    words(
      ctx,
      scene === 0
        ? "A review of the current website and an alternative approach."
        : scene === 1
          ? s.evidence
          : s.improvement,
      514,
      294,
      394,
      21,
      5,
    );
  } else if (scene === 3) {
    words(ctx, "Current website", 32, 103, 425, 23, 1, ink, true);
    words(ctx, "Proposed concept", 490, 103, 430, 23, 1, ink, true);
    website(ctx, img, 32, 127, 430, 300, 0);
    concept(ctx, s, 490, 127, 438, 300);
    words(ctx, s.improvement, 32, 466, 895, 18, 2, muted);
  } else {
    card(ctx, 32, 91, 896, 351, "#193d2e", 18);
    words(
      ctx,
      "Next step for " + s.business,
      65,
      148,
      820,
      19,
      1,
      "#cae4c9",
      true,
    );
    words(ctx, s.nextStep, 65, 217, 820, 39, 3, "#fff", true);
    words(ctx, s.agency, 65, 409, 800, 18, 1, "#daedd4");
  }
  ctx.restore();
  ctx.fillStyle = "#d7ded4";
  ctx.fillRect(32, 507, 896, 3);
  ctx.fillStyle = "#3e7250";
  ctx.fillRect(32, 507, 896 * Math.max(0, t), 3);
}

async function loadScreenshot(url: string, signal: AbortSignal) {
  const target = new URL(url, window.location.origin);
  if (target.protocol !== "https:" && target.origin !== window.location.origin)
    throw new Error("A valid audit screenshot is required.");
  const response = await fetch(target, {
    credentials:
      target.origin === window.location.origin ? "same-origin" : "omit",
    signal,
  });
  if (!response.ok || !response.body)
    throw new Error(
      "The audit screenshot could not be loaded. Refresh the video workspace.",
    );
  const reader = response.body.getReader(),
    chunks: ArrayBuffer[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 6 * 1024 * 1024) {
      await reader.cancel();
      throw new Error("The audit screenshot exceeds the renderer limit.");
    }
    chunks.push(Uint8Array.from(value).buffer);
  }
  return createImageBitmap(
    new Blob(chunks, {
      type: response.headers.get("content-type") || "image/jpeg",
    }),
  );
}

export async function renderPitchVideo(
  story: PitchStoryboard,
  screenshotUrl: string,
  narration: Blob | null,
  onProgress: (percentage: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  if (
    typeof MediaRecorder === "undefined" ||
    typeof canvas.captureStream !== "function" ||
    typeof createImageBitmap !== "function"
  )
    throw new Error(
      "Use a current desktop Chrome or Edge browser to render a video pitch.",
    );
  const codecs = narration ? ["vp9,opus", "vp8,opus"] : ["vp9", "vp8"];
  const mime = codecs
    .map((c) => "video/webm;codecs=" + c)
    .find((type) => MediaRecorder.isTypeSupported(type));
  if (!mime)
    throw new Error(
      "This browser cannot create a WebM video. Open the studio in desktop Chrome or Edge.",
    );
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("A 2D canvas is required for video rendering.");
  const audio = narration ? new AudioContext() : null;
  let stream: MediaStream | undefined,
    img: ImageBitmap | undefined,
    voice: AudioBufferSourceNode | undefined;
  try {
    if (narration && audio) {
      if (narration.size > 10 * 1024 * 1024)
        throw new Error("Choose a narration file under 10 MiB.");
      if (audio.state !== "running") {
        let timer = 0;
        try {
          await Promise.race([
            audio.resume(),
            new Promise<never>((_, reject) => {
              timer = window.setTimeout(
                () =>
                  reject(
                    new Error(
                      "Click Render in the active tab to enable narration.",
                    ),
                  ),
                3500,
              );
            }),
          ]);
        } finally {
          window.clearTimeout(timer);
        }
      }
      const samples = await audio.decodeAudioData(
        await narration.arrayBuffer(),
      );
      if (
        !Number.isFinite(samples.duration) ||
        samples.duration < 0.1 ||
        samples.duration > 55
      )
        throw new Error("Choose a narration track lasting up to 55 seconds.");
      voice = audio.createBufferSource();
      voice.buffer = samples;
    }
    img = await loadScreenshot(screenshotUrl, signal);
    signal.throwIfAborted();
    const duration = Math.min(
      45,
      Math.max(40, (voice?.buffer?.duration || 0) + 1),
    );
    frame(ctx, img, story, 0);
    stream = canvas.captureStream(framesPerSecond);
    if (voice && audio && voice.buffer) {
      const dest = audio.createMediaStreamDestination();
      voice.connect(dest);
      voice.playbackRate.value = Math.max(
        1,
        voice.buffer.duration / (duration - 0.5),
      );
      for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);
    }
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 480000,
      audioBitsPerSecond: 32000,
    });
    const captured = img;
    return await new Promise<Blob>((resolve, reject) => {
      const parts: Blob[] = [];
      let bytes = 0,
        interval = 0,
        last = -1,
        finished = false;
      function clean() {
        window.clearInterval(interval);
        signal.removeEventListener("abort", abort);
      }
      function fail(error: unknown) {
        if (finished) return;
        finished = true;
        clean();
        if (recorder.state !== "inactive") recorder.stop();
        reject(error);
      }
      function abort() {
        fail(new DOMException("Video render cancelled", "AbortError"));
      }
      recorder.ondataavailable = (e) => {
        if (!e.data.size || finished) return;
        bytes += e.data.size;
        if (bytes > maxOutput) {
          fail(
            new Error(
              "The recording exceeded 3.6 MiB. Choose a smaller narration or render again.",
            ),
          );
          return;
        }
        parts.push(e.data);
      };
      recorder.onerror = () =>
        fail(new Error("The browser could not encode this video."));
      recorder.onstop = () => {
        if (finished) return;
        finished = true;
        clean();
        if (!bytes) {
          reject(new Error("No video frames were recorded."));
          return;
        }
        onProgress(100);
        resolve(new Blob(parts, { type: "video/webm" }));
      };
      signal.addEventListener("abort", abort, { once: true });
      try {
        signal.throwIfAborted();
        recorder.start(750);
        voice?.start();
        const start = performance.now();
        interval = window.setInterval(() => {
          if (document.hidden) {
            fail(
              new Error(
                "Keep this tab visible during recording, then render again.",
              ),
            );
            return;
          }
          const elapsed = (performance.now() - start) / 1000;
          const ratio = Math.min(elapsed / duration, 1);
          frame(ctx, captured, story, ratio);
          const percent = Math.min(99, Math.floor(ratio * 100));
          if (percent !== last) {
            last = percent;
            onProgress(percent);
          }
          if (ratio === 1) {
            window.clearInterval(interval);
            if (recorder.state !== "inactive") recorder.stop();
          }
        }, 1000 / framesPerSecond);
      } catch (error) {
        fail(error);
      }
    });
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
    if (voice) {
      try {
        voice.stop();
      } catch {
        /* The voice may have already ended. */
      }
      voice.disconnect();
    }
    if (audio && audio.state !== "closed") await audio.close();
    img?.close();
    canvas.width = canvas.height = 0;
  }
}

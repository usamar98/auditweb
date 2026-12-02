export type RenderedClip = {
  id: string;
  ticket: string;
  expiresAt: string;
  blob: Blob;
};
export class ClipUploadError extends Error {
  constructor(
    message: string,
    readonly permanent = false,
  ) {
    super(message);
  }
}
function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}
export async function uploadRenderedClip(
  file: RenderedClip,
  signal: AbortSignal,
  onAttempt: (attempt: number) => void,
  fetcher = fetch,
  wait = delay,
) {
  const deadline = Date.parse(file.expiresAt);
  let error = "Upload confirmation is pending.";
  for (let attempt = 0; attempt < 3; attempt++) {
    signal.throwIfAborted();
    onAttempt(attempt + 1);
    let pause = [750, 2000, 0][attempt];
    try {
      const res = await fetcher(
        "/api/workspace/pitch-video?id=" +
          encodeURIComponent(file.id) +
          "&ticket=" +
          encodeURIComponent(file.ticket),
        {
          method: "PUT",
          headers: { "Content-Type": "video/webm" },
          body: file.blob,
          signal: AbortSignal.any([signal, AbortSignal.timeout(48000)]),
        },
      );
      const payload = await res.json().catch(() => null);
      if (res.ok && payload?.data?.saved === true) return;
      error =
        typeof payload?.error === "string"
          ? payload.error
          : "Upload confirmation is pending.";
      if (res.status === 401)
        throw new ClipUploadError(
          "Sign in to this workspace and retry the upload.",
        );
      if (!res.ok && res.status < 500 && ![408, 425, 429].includes(res.status))
        throw new ClipUploadError(error, true);
      const retryAfter = Number(res.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) {
        if (retryAfter > 10) break;
        pause = Math.max(pause, retryAfter * 1000);
      }
    } catch (e) {
      if (e instanceof ClipUploadError) throw e;
      signal.throwIfAborted();
      error = "The upload could not be confirmed.";
    }
    // A manual retry may still confirm a successful commit after expiration.
    if (attempt === 2 || Date.now() + pause >= deadline) break;
    await wait(pause, signal);
  }
  throw new ClipUploadError(
    error + " Retry this recording without rendering again.",
  );
}

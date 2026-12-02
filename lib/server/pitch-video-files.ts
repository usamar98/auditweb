import { createHash } from "node:crypto";
import { HttpError, uuid } from "./http";
import { checked, service } from "./session";
import { videoBucket } from "./pitch-video";
const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

type StorageFailure = {
  name?: string;
  message?: string;
  statusCode?: string | number;
  status?: number;
  code?: string;
  error?: string;
};
export function isDuplicateClip(error: StorageFailure) {
  const identifiers = [error.code, error.error, error.name, error.statusCode];
  return (
    identifiers.some((x) =>
      ["Duplicate", "ResourceAlreadyExists", "KeyAlreadyExists"].includes(
        String(x),
      ),
    ) ||
    Number(error.statusCode) === 409 ||
    error.status === 409 ||
    /^(?:the )?(?:resource|object|key) already exists\.?$/i.test(
      error.message || "",
    )
  );
}

export async function persistClip(
  wid: string,
  id: string,
  ticket: string,
  bytes: Buffer,
) {
  // One bounded operation covers authorization, Storage, duplicate verification and commit.
  const db = service(AbortSignal.timeout(43000)),
    bucket = db.storage.from(videoBucket);
  const params = { wid, aid: id, ticket_id: ticket };
  const hash = digest(bytes);
  const state = checked(
    await db.rpc("begin_pitch_upload", {
      ...params,
      digest: hash,
      length_bytes: bytes.length,
    }),
  );
  if (state === "saved") return;
  if (state === "different")
    throw new HttpError(409, "This ticket belongs to a different recording.");
  if (state !== "upload")
    throw new HttpError(
      410,
      "The render reservation expired. Download the recording or start a new render.",
    );
  const path = wid + "/" + ticket + ".webm";
  const saved = await bucket.upload(path, bytes, {
    contentType: "video/webm",
    upsert: false,
  });
  if (saved.error) {
    if (!isDuplicateClip(saved.error))
      throw new HttpError(
        503,
        "Storage could not confirm the upload. Retry with the same recording.",
      );
    // Some Storage versions wrap duplicate keys inside HTTP 400. Verify the
    // actual private object before allowing a lost response to become a receipt.
    const existing = await bucket.download(path);
    if (existing.error || !existing.data)
      throw new HttpError(
        503,
        "The previous upload is unconfirmed. Retry with the same recording.",
      );
    if (
      existing.data.size !== bytes.length ||
      digest(new Uint8Array(await existing.data.arrayBuffer())) !== hash
    )
      throw new HttpError(
        409,
        "Stored bytes do not match this recording. Download it and discard this reservation.",
      );
  }
  const done = checked(await db.rpc("finish_pitch_video", params));
  if (!done?.saved)
    throw new HttpError(
      410,
      "The render reservation expired. Download the recording or start a new render.",
    );
}

type CleanupJob = { wid: string; vid: string; lease: string };
export async function cleanPitchVideoFiles() {
  const db = service(AbortSignal.timeout(25000));
  const jobs = checked(
    await db.rpc("claim_pitch_video_cleanup", { maximum: 8 }),
  ) as CleanupJob[];
  const outcomes = await Promise.allSettled(
    (jobs || []).map(async (job) => {
      // Only reconstruct canonical server-generated keys from the claimed UUIDs.
      const wid = uuid.parse(job.wid),
        vid = uuid.parse(job.vid),
        lease = uuid.parse(job.lease);
      const path = wid + "/" + vid + ".webm";
      const removal = await db.storage.from(videoBucket).remove([path]);
      const complete =
        !removal.error ||
        removal.error.status === 404 ||
        removal.error.statusCode === "404";
      const recorded = checked(
        await db.rpc("complete_pitch_video_cleanup", {
          wid,
          vid,
          lease,
          succeeded: complete,
        }),
      );
      return complete && recorded === true;
    }),
  );
  return outcomes.filter((r) => r.status === "fulfilled" && r.value).length;
}

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import {
  ClipUploadError,
  uploadRenderedClip,
  type RenderedClip,
} from "../lib/agency/video-upload";
import {
  cleanPitchVideoFiles,
  persistClip,
} from "../lib/server/pitch-video-files";

const file = (): RenderedClip => ({
  id: randomUUID(),
  ticket: randomUUID(),
  expiresAt: new Date(Date.now() + 300_000).toISOString(),
  blob: new Blob(["single immutable video"], { type: "video/webm" }),
});
const nowait = async () => {};
const success = () => Response.json({ data: { saved: true } });
test("network failure and transient storage errors retry the identical upload", async () => {
  const clip = file(),
    attempts: number[] = [],
    delays: number[] = [];
  const urls: string[] = [];
  const send: typeof fetch = async (url, init) => {
    urls.push(String(url));
    assert.equal(init?.body, clip.blob);
    assert.equal(init?.method, "PUT");
    assert.ok(init.signal);
    if (urls.length === 1) throw new TypeError("network disconnected");
    if (urls.length === 2)
      return Response.json({ error: "try again" }, { status: 503 });
    return success();
  };
  await uploadRenderedClip(
    clip,
    new AbortController().signal,
    (n) => attempts.push(n),
    send,
    async (ms) => {
      delays.push(ms);
    },
  );
  assert.deepEqual(attempts, [1, 2, 3]);
  assert.deepEqual(delays, [750, 2000]);
  assert.equal(new Set(urls).size, 1);
  assert.ok(urls[0].endsWith("ticket=" + clip.ticket));
});

test("manual retry can reconcile a saved recording after bounded retries or expiration", async () => {
  const clip = file();
  let requests = 0;
  const send: typeof fetch = async (_url, init) => {
    assert.equal(init?.body, clip.blob);
    return ++requests === 4
      ? success()
      : Response.json({ error: "still pending" }, { status: 503 });
  };
  const abort = new AbortController();
  await assert.rejects(
    uploadRenderedClip(clip, abort.signal, () => {}, send, nowait),
    (e) => e instanceof ClipUploadError && !e.permanent,
  );
  assert.equal(requests, 3);
  await uploadRenderedClip(
    { ...clip, expiresAt: new Date(0).toISOString() },
    abort.signal,
    () => {},
    send,
    nowait,
  );
  assert.equal(requests, 4);
});

test("terminal expiration keeps the local file and cancellation stops backoff", async () => {
  const clip = file(),
    abort = new AbortController();
  let calls = 0;
  await assert.rejects(
    uploadRenderedClip(
      clip,
      abort.signal,
      () => {},
      async () => {
        calls++;
        return Response.json({ error: "expired" }, { status: 410 });
      },
      nowait,
    ),
    (e) => e instanceof ClipUploadError && e.permanent,
  );
  assert.equal(calls, 1);
  assert.equal(await clip.blob.text(), "single immutable video");
  await assert.rejects(
    uploadRenderedClip(
      clip,
      abort.signal,
      () => {},
      async () => {
        calls++;
        return Response.json({ error: "busy" }, { status: 503 });
      },
      async () => {
        abort.abort();
      },
    ),
    (e) => e instanceof DOMException && e.name === "AbortError",
  );
  assert.equal(calls, 2);
});

function mockService(t: TestContext, handler: typeof fetch) {
  const previousURL = process.env.NEXT_PUBLIC_SUPABASE_URL,
    previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://video-fixture.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-key";
  t.after(() => {
    if (previousURL === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousURL;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  });
  t.mock.method(globalThis, "fetch", handler);
}

test("an ambiguous upload reconciles a duplicate private object before committing once", async (t) => {
  const wid = randomUUID(),
    aid = randomUUID(),
    ticket = randomUUID(),
    bytes = Buffer.from("single immutable video");
  const key = wid + "/" + ticket + ".webm",
    hash = createHash("sha256").update(bytes).digest("hex");
  let stored = false,
    final = false,
    uploads = 0,
    downloads = 0,
    finishes = 0;
  mockService(t, async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/rpc/begin_pitch_upload")) {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        wid,
        aid,
        ticket_id: ticket,
        digest: hash,
        length_bytes: bytes.length,
      });
      return Response.json(final ? "saved" : "upload");
    }
    if (path.endsWith("/rpc/finish_pitch_video")) {
      finishes++;
      final = true;
      return Response.json({ saved: true });
    }
    assert.ok(path.endsWith("/pitch-videos/" + key), path);
    if (init?.method === "POST") {
      uploads++;
      if (stored)
        return Response.json(
          { message: "The resource already exists", code: "Duplicate" },
          { status: 400 },
        );
      stored = true;
      return Response.json(
        { message: "Storage response lost" },
        { status: 503 },
      );
    }
    assert.equal(init?.method, "GET");
    downloads++;
    return new Response(bytes);
  });
  await assert.rejects(
    persistClip(wid, aid, ticket, bytes),
    /Storage could not confirm/,
  );
  await persistClip(wid, aid, ticket, bytes);
  await persistClip(wid, aid, ticket, bytes);
  assert.deepEqual(
    { uploads, downloads, finishes },
    { uploads: 2, downloads: 1, finishes: 1 },
  );
});

test("different bytes at the immutable path never finalize", async (t) => {
  let finishes = 0;
  mockService(t, async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/rpc/begin_pitch_upload"))
      return Response.json("upload");
    if (path.endsWith("/rpc/finish_pitch_video")) {
      finishes++;
      return Response.json({ saved: true });
    }
    if (init?.method === "POST")
      return Response.json({ message: "Duplicate" }, { status: 409 });
    return new Response("123456789012345X");
  });
  await assert.rejects(
    persistClip(
      randomUUID(),
      randomUUID(),
      randomUUID(),
      Buffer.from("1234567890123456"),
    ),
    /do not match/,
  );
  assert.equal(finishes, 0);
});

test("cleanup removes only canonical leased bucket keys and records failed removals for retry", async (t) => {
  const wid = randomUUID(),
    good = { wid, vid: randomUUID(), lease: randomUUID() },
    failed = { wid, vid: randomUUID(), lease: randomUUID() };
  const acks: Record<string, unknown>[] = [];
  mockService(t, async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/rpc/claim_pitch_video_cleanup"))
      return Response.json([good, failed, { ...good, vid: "../bad-key" }]);
    if (path.endsWith("/rpc/complete_pitch_video_cleanup")) {
      acks.push(JSON.parse(String(init?.body)));
      return Response.json(true);
    }
    assert.match(path, /\/storage\/v1\/object\/pitch-videos$/);
    assert.equal(init?.method, "DELETE");
    const keys = JSON.parse(String(init?.body)).prefixes;
    if (keys[0] === wid + "/" + good.vid + ".webm") return Response.json([]);
    assert.deepEqual(keys, [wid + "/" + failed.vid + ".webm"]);
    return Response.json({ message: "Storage unavailable" }, { status: 503 });
  });
  assert.equal(await cleanPitchVideoFiles(), 1);
  assert.deepEqual(
    acks.find((a) => a.vid === good.vid),
    { ...good, succeeded: true },
  );
  assert.deepEqual(
    acks.find((a) => a.vid === failed.vid),
    { ...failed, succeeded: false },
  );
  assert.equal(acks.length, 2);
});

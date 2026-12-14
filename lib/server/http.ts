import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { validatePublicUrl } from "../intelligence/network";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const ok = (data: unknown, status = 200) =>
  Response.json(
    { data },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
export function problem(error: unknown) {
  if (error instanceof z.ZodError)
    return Response.json(
      {
        error: error.issues
          .map((i) => [i.path.join("."), i.message].filter(Boolean).join(" "))
          .slice(0, 3)
          .join(". "),
      },
      { status: 400 },
    );
  if (error instanceof HttpError)
    return Response.json({ error: error.message }, { status: error.status });
  console.error(
    JSON.stringify({
      event: "api_error",
      type: error instanceof Error ? error.name : "Unknown",
    }),
  );
  return Response.json(
    { error: "The request could not be completed. Please try again." },
    { status: 500 },
  );
}
export async function handle(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (error) {
    return problem(error);
  }
}
export function appUrl() {
  if (!process.env.NEXT_PUBLIC_APP_URL && process.env.NODE_ENV === "production")
    throw new HttpError(503, "The application URL needs configuration.");
  return new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000")
    .origin;
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin && origin !== appUrl()) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new HttpError(403, "Cross-site request rejected.");
}
export async function readText(request: Request | Response, limit: number) {
  if (Number(request.headers.get("content-length")) > limit)
    throw new HttpError(413, "Request exceeds the size limit.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body is required.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    size += r.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, "Request exceeds the size limit.");
    }
    chunks.push(r.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function body(request: Request, limit = 256 * 1024) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new HttpError(415, "Send a JSON request.");
  const raw = await readText(request, limit);
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
}
export const hashToken = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export function machine(request: Request, key: string) {
  const expected = process.env[key];
  if (!expected || expected.length < 32)
    throw new HttpError(503, "Service authentication needs configuration.");
  const actual = request.headers.get("authorization") || "";
  if (
    !timingSafeEqual(
      Buffer.from(hashToken(actual)),
      Buffer.from(hashToken("Bearer " + expected)),
    )
  )
    throw new HttpError(403, "Access denied.");
}
export function networkKey(request: Request) {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32)
    throw new HttpError(503, "Public analysis needs rate limit configuration.");
  // Only Vercel's platform-owned forwarding header is trusted. Other deployments share one bucket.
  const source = process.env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0] || "shared"
    : "shared";
  return createHmac("sha256", secret).update(source.trim()).digest("hex");
}
export const uuid = z.string().uuid();
export const textField = z.string().trim().max(300);
export const urlField = z
  .string()
  .trim()
  .max(2048)
  .transform((v, ctx) => {
    try {
      return validatePublicUrl(v.includes("://") ? v : "https://" + v).href;
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Enter a public HTTP or HTTPS website.",
      });
      return z.NEVER;
    }
  });

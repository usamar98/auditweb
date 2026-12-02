import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "@/lib/server/http";
function sign(payload: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new HttpError(503, "Email delivery needs configuration.");
  return createHmac("sha256", key)
    .update("sitetopitch/recipient-opt-out/v1/" + payload)
    .digest("base64url");
}
export function optOutToken(wid: string, digest: string) {
  const payload = wid + "." + digest;
  return payload + "." + sign(payload);
}
export function verifyOptOutToken(token: string) {
  const match =
    /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})\.([\w-]{43})$/.exec(
      token,
    );
  if (
    !match ||
    !timingSafeEqual(
      Buffer.from(sign(match[1] + "." + match[2])),
      Buffer.from(match[3]),
    )
  )
    throw new HttpError(404, "Opt-out link not found.");
  return { wid: match[1], digest: match[2] };
}

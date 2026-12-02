import { handle, hashToken, HttpError } from "@/lib/server/http";
import { checked, service } from "@/lib/server/session";
function token(req: Request) {
  const t = new URL(req.url).searchParams.get("token");
  if (!t || !/^[\w-]{43}$/.test(t))
    throw new HttpError(400, "Invalid unsubscribe link.");
  return t;
}
export const GET = (req: Request) =>
  handle(async () => {
    token(req);
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Buyer Radar email preferences</title><main><h1>Stop emails for this saved search</h1><form method="post"><button type="submit">Unsubscribe</button></form></main></html>',
      {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy":
            "default-src \'none\'; form-action \'self\'; frame-ancestors \'none\'",
        },
      },
    );
  });
export const POST = (req: Request) =>
  handle(async () => {
    const t = token(req);
    checked(
      await service()
        .from("radar_searches")
        .update({ email_enabled: false })
        .eq("unsubscribe_digest", hashToken(t)),
    );
    return new Response("Email alerts for this search are turned off.", {
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  });

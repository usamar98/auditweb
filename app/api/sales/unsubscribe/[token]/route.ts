import { handle, HttpError, sameOrigin, readText } from "@/lib/server/http";
import { verifyOptOutToken } from "@/lib/sales/opt-out";
import { suppressEmailDigest } from "@/lib/research/contacts-server";
import { limit } from "@/lib/server/session";
type Context = { params: Promise<{ token: string }> };
function page(complete: boolean) {
  const content = complete
    ? "<h1>Proposal emails stopped</h1><p>This agency can no longer send proposals to this address through SiteToPitch.</p>"
    : "<h1>Stop proposal emails from this agency?</h1><p>This preference applies to the address that received the proposal.</p><form method='post'><button name='confirm' value='yes'>Stop proposal emails</button></form>";
  return new Response(
    "<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Proposal email preferences</title><style>body{max-width:36rem;margin:12vh auto;padding:1rem;font:1.1rem/1.6 system-ui;color:#1c3429}button{font:inherit;color:white;background:#175b45;border:0;border-radius:6px;padding:.6rem 1rem}</style><main>" +
      content +
      "</main></html>",
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex,nofollow",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  );
}
export const GET = (_request: Request, c: Context) =>
  handle(async () => {
    verifyOptOutToken((await c.params).token);
    return page(false);
  });
export const POST = (request: Request, c: Context) =>
  handle(async () => {
    sameOrigin(request);
    const { wid, digest } = verifyOptOutToken((await c.params).token);
    if (
      !request.headers
        .get("content-type")
        ?.startsWith("application/x-www-form-urlencoded") ||
      new URLSearchParams(await readText(request, 512)).get("confirm") !== "yes"
    )
      throw new HttpError(400, "Confirm the opt-out request.");
    await limit("proposal-opt-out:" + wid + ":" + digest, 15, 60);
    await suppressEmailDigest(wid, digest);
    return page(true);
  });

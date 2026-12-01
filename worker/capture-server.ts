import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { render } from "./render";
import { captureInput } from "./capture";

const token = process.env.BROWSER_CAPTURE_TOKEN;
if (!token || token.length < 32)
  throw new Error(
    "Set BROWSER_CAPTURE_TOKEN to a random secret of at least 32 characters.",
  );
const expected = Buffer.from("Bearer " + token);
let busy = false;
const server = createServer(async (req, res) => {
  const supplied = Buffer.from(req.headers.authorization ?? "");
  if (
    req.method !== "POST" ||
    req.url !== "/capture" ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    res.writeHead(404).end();
    return;
  }
  if (busy) {
    res.writeHead(429).end();
    return;
  }
  busy = true;
  try {
    let length = 0;
    const parts: Buffer[] = [];
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 5_000_000) {
        res.writeHead(413).end();
        return;
      }
      parts.push(chunk);
    }
    const input = captureInput.parse(
      JSON.parse(Buffer.concat(parts).toString("utf8")),
    );
    const result = await render(input);
    res
      .writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      })
      .end(JSON.stringify(result));
  } catch {
    res
      .writeHead(422)
      .end(JSON.stringify({ error: "The page could not be captured." }));
  } finally {
    busy = false;
  }
});
server.requestTimeout = 18000;
server.headersTimeout = 5000;
server.listen(Number(process.env.CAPTURE_PORT ?? "8080"), "127.0.0.1", () => {
  const addr = server.address();
  if (addr && typeof addr !== "string") process.send?.({ port: addr.port });
});

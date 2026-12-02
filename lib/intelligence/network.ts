import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

const agent = "PitchAuditBot/1.0";
const specialV4 = [
  "0.0.0.0/8",
  "192.0.0.0/24",
  "192.88.99.0/24",
  "192.0.2.0/24",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "198.18.0.0/15",
  "100.64.0.0/10",
];
const specialV6 = ["2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"];
function inRange(address: ipaddr.IPv4 | ipaddr.IPv6, range: string) {
  const [network, prefix] = ipaddr.parseCIDR(range);
  return address.kind() === network.kind() && address.match(network, prefix);
}
export function isPublicAddress(value: string): boolean {
  if (!ipaddr.isValid(value) || value.includes("%")) return false;
  const address = ipaddr.parse(value);
  if (address.range() !== "unicast") return false;
  if (address.kind() === "ipv4")
    return !specialV4.some((range) => inRange(address, range));
  return (
    inRange(address, "2000::/3") &&
    !specialV6.some((range) => inRange(address, range))
  );
}
export function validatePublicUrl(input: string): URL {
  if (input.length > 2048) throw new Error("The website address is too long.");
  const url = new URL(input);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  )
    throw new Error("Use a public HTTP or HTTPS address on its standard port.");
  const hostname = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (
    isIP(hostname)
      ? !isPublicAddress(hostname)
      : !hostname.includes(".") ||
        /(?:^|\.)(?:localhost|local|internal|lan|test|invalid|onion|home\.arpa)$/.test(
          hostname,
        )
  )
    throw new Error(
      "This destination is outside the permitted public network.",
    );
  url.hash = "";
  return url;
}
type PublicResolver = (
  name: string,
  options: { all: true; verbatim: true },
) => Promise<{ address: string; family: number }[]>;
export async function resolvePublicHost(
  hostname: string,
  resolver: PublicResolver = lookup,
) {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await resolver(host, { all: true, verbatim: true });
  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicAddress(address))
  )
    throw new Error(
      "The hostname resolves outside the permitted public network.",
    );
  return addresses.find(({ family }) => family === 4) ?? addresses[0];
}
export interface SafeResponse {
  url: string;
  status: number;
  type: string;
  bytes: Buffer;
  declaredBytes: number | null;
  location?: string;
  retryAfter?: string;
}
export interface SafeOptions {
  bytes?: number;
  timeout?: number;
  redirects?: number;
  method?: "GET" | "HEAD";
  signal?: AbortSignal;
  beforeRequest?: (url: URL) => Promise<void>;
}
async function withAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  signal.throwIfAborted();
  let cancel = () => {};
  const failure = new Promise<never>((_, reject) => {
    cancel = () => reject(new Error("Website request timed out."));
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    return await Promise.race([promise, failure]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
async function getOnce(
  url: URL,
  maxBytes: number,
  method: "GET" | "HEAD",
  signal: AbortSignal,
): Promise<SafeResponse> {
  const dest = await withAbort(resolvePublicHost(url.hostname), signal);
  const transport = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    // Keep the original Host and TLS SNI but connect only to the address just validated.
    const request = transport.request(
      url,
      {
        method,
        signal,
        agent: false,
        family: dest.family,
        lookup: (_hostname, _opts, cb) => cb(null, dest.address, dest.family),
        headers: {
          "User-Agent": agent,
          Accept: "*/*",
          "Accept-Encoding": "identity",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const headerSize = Number(response.headers["content-length"]);
        const meta = {
          url: url.href,
          status,
          type: (response.headers["content-type"] ?? "")
            .toLowerCase()
            .split(";")[0]
            .trim(),
          declaredBytes:
            Number.isSafeInteger(headerSize) && headerSize >= 0
              ? headerSize
              : null,
          location: response.headers.location,
          retryAfter: response.headers["retry-after"],
        };
        if (method === "HEAD" || [301, 302, 303, 307, 308].includes(status)) {
          resolve({ ...meta, bytes: Buffer.alloc(0) });
          response.destroy();
          return;
        }
        if (
          Number(response.headers["content-length"]) > maxBytes ||
          (response.headers["content-encoding"] &&
            response.headers["content-encoding"] !== "identity")
        ) {
          reject(
            new Error(
              "The response exceeds the scan budget or uses unsupported encoding.",
            ),
          );
          response.destroy();
          return;
        }
        let length = 0;
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > maxBytes)
            response.destroy(
              new Error("The response exceeds the scan budget."),
            );
          else chunks.push(chunk);
        });
        response.on("end", () =>
          resolve({ ...meta, bytes: Buffer.concat(chunks) }),
        );
        response.on("error", reject);
        response.on("aborted", () =>
          reject(new Error("The website interrupted its response.")),
        );
      },
    );
    request.on("error", reject);
    request.end();
  });
}
export async function safeFetch(
  input: string,
  options: SafeOptions = {},
): Promise<SafeResponse> {
  let url = validatePublicUrl(input);
  const redirects = options.redirects ?? 3;
  const timeout = AbortSignal.timeout(options.timeout ?? 7500);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  for (let hops = 0; hops <= redirects; hops++) {
    if (options.beforeRequest)
      await withAbort(options.beforeRequest(url), signal);
    const response = await getOnce(
      url,
      options.bytes ?? 1_500_000,
      options.method ?? "GET",
      signal,
    );
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    if (!response.location || hops === redirects)
      throw new Error("The website exceeded the redirect limit.");
    url = validatePublicUrl(new URL(response.location, url).href);
  }
  throw new Error("Unable to load the website.");
}

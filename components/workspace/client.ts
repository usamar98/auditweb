import { createBrowserClient } from "@supabase/ssr";

export function authClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key)
    throw new Error(
      "Account access is unavailable. The site owner needs to configure Supabase.",
    );
  return createBrowserClient(url, key);
}

export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.error)
    throw new Error(
      typeof payload?.error === "string"
        ? payload.error
        : "Unable to complete your request. Please try again.",
    );
  return payload.data;
}

export function action<T>(name: string, body: unknown) {
  return api<T>("/api/workspace/" + name, body);
}

export async function downloadFile(path: string, filename: string) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error || "Download unavailable.");
  }
  const url = URL.createObjectURL(await response.blob()),
    link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export function safeHttp(input?: string) {
  if (!input) return undefined;
  try {
    const url = new URL(input);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    return undefined;
  }
}

export function dateLabel(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export function label(value?: string) {
  if (!value) return "—";
  const text = value.replace(/[_-]/g, " ");
  return text[0].toUpperCase() + text.slice(1);
}

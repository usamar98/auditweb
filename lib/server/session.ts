import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { HttpError } from "./http";

export function publicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}
export async function authClient() {
  const conf = publicConfig();
  if (!conf) throw new HttpError(503, "Connect Supabase to enable accounts.");
  const jar = await cookies();
  return createServerClient(conf.url, conf.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values)
            jar.set(name, value, options);
        } catch {
          /* Server components receive refreshed cookies through the proxy. */
        }
      },
    },
  });
}
export function service(signal?: AbortSignal) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new HttpError(503, "The workspace database needs configuration.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    ...(signal
      ? {
          global: {
            fetch: (input, init) =>
              fetch(input, {
                ...init,
                signal: init?.signal
                  ? AbortSignal.any([signal, init.signal])
                  : signal,
              }),
          },
        }
      : {}),
  });
}
type DbError = { message: string; code?: string };
export function checked<T>(result: { data: T; error: DbError | null }): T {
  if (result.error) {
    const message = result.error.message;
    if (message === "Monitoring requires Agency")
      throw new HttpError(
        402,
        "Monitoring requires Lifetime or Monthly access.",
      );
    if (
      [
        "Use the billing portal to change an existing subscription",
        "This price is no longer available",
        "Lifetime access is already active",
      ].includes(message)
    )
      throw new HttpError(409, message);
    if (
      [
        "Prospect limit reached",
        "No sales package credits remain",
        "Monitoring limit reached",
      ].includes(message)
    )
      throw new HttpError(402, message);
    if (
      result.error.code === "PGRST116" ||
      result.error.code === "P0002" ||
      message.endsWith("not found")
    )
      throw new HttpError(404, "Record not found.");
    throw new Error(
      "Database request failed (" + (result.error.code || "unknown") + ")",
    );
  }
  return result.data;
}
export function required<T>(result: {
  data: T;
  error: DbError | null;
}): NonNullable<T> {
  const v = checked(result);
  if (v == null) throw new HttpError(404, "Record not found.");
  return v;
}
export const getWorkspace = cache(async () => {
  if (!publicConfig()) return null;
  const auth = await authClient();
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) return null;
  const result = await auth
    .from("workspaces")
    .select("id,name,onboarded,preferences")
    .eq("owner_id", user.id)
    .maybeSingle();
  const workspace = checked(result);
  if (!workspace) return null;
  const plan = checked(
    await service().rpc("active_plan", { wid: workspace.id }),
  );
  const intent = user.user_metadata?.purchase_intent;
  return {
    ...workspace,
    userId: user.id,
    email: user.email || "",
    purchaseIntent: ["lifetime", "monthly", "available"].includes(intent)
      ? intent
      : undefined,
    plan: (Array.isArray(plan) ? plan[0] : plan).id as string,
  } as {
    id: string;
    name: string;
    onboarded: boolean;
    preferences: Record<string, unknown>;
    userId: string;
    email: string;
    purchaseIntent?: "lifetime" | "monthly" | "available";
    plan: string;
  };
});
export async function requireWorkspace() {
  const w = await getWorkspace();
  if (!w) throw new HttpError(401, "Sign in to access your workspace.");
  return w;
}
export type Workspace = NonNullable<Awaited<ReturnType<typeof getWorkspace>>>;
export async function getAdmin() {
  const w = await getWorkspace();
  return (
    !!w &&
    (process.env.ADMIN_USER_IDS || "")
      .split(",")
      .map((v) => v.trim())
      .includes(w.userId)
  );
}
export async function limit(bucket: string, maximum: number, seconds: number) {
  if (
    !checked(await service().rpc("limit_request", { bucket, maximum, seconds }))
  )
    throw new HttpError(429, "Request limit reached. Please try again later.");
}
export async function signedMedia(path?: string | null) {
  if (!path) return null;
  const { data } = await service()
    .storage.from("pitchaudit-media")
    .createSignedUrl(path, 600);
  return data?.signedUrl || null;
}

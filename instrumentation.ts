export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const configured = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ];
  if (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) configured.splice(1, 1);
  if (
    configured.some((k) => process.env[k]) &&
    !configured.every((k) => process.env[k])
  )
    throw new Error(
      "Complete Supabase configuration before serving workspaces.",
    );
  if (
    process.env.SHIP_OR_DIE_SCRIPT_SRC &&
    !process.env.SHIP_OR_DIE_SCRIPT_SRC.startsWith("https://")
  )
    throw new Error("The official tracking script requires an HTTPS URL.");
  const attributes = JSON.parse(
    process.env.SHIP_OR_DIE_SCRIPT_DATA_JSON || "{}",
  );
  if (
    !attributes ||
    Array.isArray(attributes) ||
    typeof attributes !== "object" ||
    Object.entries(attributes).some(
      ([k, v]) => !/^data-[a-z0-9-]+$/.test(k) || typeof v !== "string",
    )
  )
    throw new Error(
      "Use the exact data attributes provided by the hackathon organizer.",
    );
}
export async function onRequestError(
  error: Error & { digest?: string },
  _request: unknown,
  context: { routePath: string; routeType: string },
) {
  const event = {
    event: "next.request_error",
    route: context.routePath,
    type: context.routeType,
    digest: error.digest || null,
    at: new Date().toISOString(),
  };
  console.error(JSON.stringify(event));
  const endpoint = process.env.ERROR_MONITOR_URL;
  if (!endpoint?.startsWith("https://")) return;
  try {
    await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.ERROR_MONITOR_TOKEN
          ? { Authorization: "Bearer " + process.env.ERROR_MONITOR_TOKEN }
          : {}),
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* The browser still receives the original error response. */
  }
}

import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

type AuthConfig = Record<string, unknown>;
type Options = {
  projectRef: string;
  token: string;
  from: string;
  sendingKey?: string;
  apply?: boolean;
  replaceSmtp?: boolean;
  rotateKey?: boolean;
};

function senderFields(from: string) {
  const labelled = /^([^<>\r\n]+)\s+<([^<>\s]+)>$/.exec(from.trim());
  const email = labelled ? labelled[2] : from.trim();
  if (!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email))
    throw new Error(
      "Set EMAIL_FROM to one verified address, optionally with a display name.",
    );
  return {
    smtp_admin_email: email,
    smtp_sender_name: labelled?.[1].trim() || "SiteToPitch",
  };
}

// Return only setting names. The Management API response can contain provider secrets.
export async function configureAuthSmtp(
  options: Options,
  request: typeof fetch = fetch,
) {
  if (!/^[a-z0-9]{20}$/.test(options.projectRef))
    throw new Error(
      "Supply the 20-character SiteToPitch project reference with --project-ref.",
    );
  if (!options.token)
    throw new Error("Set SUPABASE_ACCESS_TOKEN in the operator environment.");
  const desired: AuthConfig = {
    ...senderFields(options.from),
    smtp_host: "smtp.resend.com",
    smtp_port: "465",
    smtp_user: "resend",
    external_email_enabled: true,
    mailer_autoconfirm: false,
  };
  const url =
    "https://api.supabase.com/v1/projects/" +
    options.projectRef +
    "/config/auth";
  async function call(method: "GET" | "PATCH", patch?: AuthConfig) {
    const res = await request(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: "Bearer " + options.token,
        "Content-Type": "application/json",
      },
      ...(patch ? { body: JSON.stringify(patch) } : {}),
    });
    if (!res.ok)
      throw new Error(
        "Supabase Auth configuration " +
          method +
          " returned HTTP " +
          res.status +
          ".",
      );
    return res;
  }
  async function readConfig(): Promise<AuthConfig> {
    const res = await call("GET");
    const value = await res.json().catch(() => null);
    if (
      typeof value?.mailer_autoconfirm !== "boolean" ||
      typeof value?.disable_signup !== "boolean"
    )
      throw new Error(
        "The Management API returned an incomplete Auth configuration.",
      );
    return value;
  }
  function different(config: AuthConfig) {
    return Object.fromEntries(
      Object.entries(desired).filter(([key, value]) =>
        key === "smtp_port"
          ? String(config[key]) !== value
          : config[key] !== value,
      ),
    );
  }

  const current = await readConfig();
  if (current.hook_send_email_enabled)
    throw new Error(
      "An active Send Email Hook controls delivery. Review it in Supabase Authentication before choosing SMTP.",
    );
  if (current.disable_signup)
    throw new Error(
      "Registration is disabled for this project. Review Allow new users to sign up in Supabase first.",
    );
  const changes = different(current);
  const existingTransport = Boolean(
    current.smtp_host && current.smtp_host !== desired.smtp_host,
  );
  // The API may hide stored passwords. Keep an existing Resend credential in place
  // until the operator explicitly supplies a replacement.
  const needsKey = Boolean(
    options.rotateKey || changes.smtp_host || changes.smtp_user,
  );
  const fields = [...Object.keys(changes), ...(needsKey ? ["smtp_pass"] : [])];
  if (!options.apply || !fields.length)
    return { fields, replaced: existingTransport, applied: false };
  if (existingTransport && !options.replaceSmtp)
    throw new Error(
      "Another SMTP host is configured. Review the existing transport and pass --replace-smtp to replace it.",
    );
  if (needsKey && !options.sendingKey?.trim())
    throw new Error(
      "Set RESEND_API_KEY to a sending key for the verified sender domain.",
    );
  if (needsKey) changes.smtp_pass = options.sendingKey;
  await call("PATCH", changes);
  const remaining = different(await readConfig());
  if (Object.keys(remaining).length)
    throw new Error(
      "Supabase has not reflected all requested email settings. Run the check again.",
    );
  return { fields, replaced: existingTransport, applied: true };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  (async () => {
    const { values } = parseArgs({
      options: {
        "project-ref": { type: "string" },
        apply: { type: "boolean" },
        "replace-smtp": { type: "boolean" },
        "rotate-key": { type: "boolean" },
      },
    });
    const result = await configureAuthSmtp({
      projectRef: values["project-ref"] || "",
      token: process.env.SUPABASE_ACCESS_TOKEN || "",
      from: process.env.EMAIL_FROM || "",
      sendingKey: process.env.RESEND_API_KEY,
      apply: values.apply,
      replaceSmtp: values["replace-smtp"],
      rotateKey: values["rotate-key"],
    });
    const outcome = !result.fields.length
      ? "Email settings match."
      : (result.applied ? "Applied " : "Would update ") +
        result.fields.join(", ") +
        ".";
    console.log("Project " + values["project-ref"] + ". " + outcome);
    if (result.replaced && !result.applied)
      console.log("This would replace an existing SMTP host.");
  })().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Email configuration failed.",
    );
    process.exitCode = 1;
  });
}

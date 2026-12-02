import { checked, service } from "./session";
import { activeRequest, day, filtersSchema, matches } from "../radar/model";
import {
  ProviderFailure,
  ukProcurement,
  type Normalized,
  type RadarProvider,
} from "../radar/providers";
import { interpretRequest } from "../radar/interpret";
import {
  publicActiveRows,
  radarPool,
  servicesFor,
  unsubscribeUrl,
} from "./radar";
import { appUrl } from "./http";

export async function latestNotice(
  provider: RadarProvider,
  seed: Pick<Normalized, "external_id" | "source_url">,
  now: string,
) {
  const detail = await provider.fetch(seed.external_id);
  const revisions = detail.releases
    .map((raw) => provider.normalize(raw, now))
    .filter(
      (x): x is Normalized => x !== null && x.external_id === seed.external_id,
    );
  const [record] = provider.deduplicate(revisions);
  if (!record)
    throw new Error("Procurement record has no valid matching release.");
  const firstTender = revisions
    .filter(
      (x) => x.classification === "Public RFP or tender" && x.published_at,
    )
    .map((x) => x.published_at!)
    .sort()[0];
  if (firstTender) record.published_at = firstTender;
  return record;
}
async function ingest(provider: RadarProvider) {
  if (provider.healthCheck() !== "enabled")
    return { status: "disabled", stored: 0 };
  const db = service(),
    [state] =
      checked(await db.rpc("radar_claim_source", { provider: provider.key })) ||
      [];
  if (!state) return { status: "waiting", stored: 0 };
  let stored = 0,
    aiBudget = 3;
  const now = new Date().toISOString();
  const stopAt = Date.now() + 85_000;
  const finish = async (values: Record<string, unknown>) =>
    checked(
      await db
        .from("radar_source_state")
        .update(values)
        .eq("source", provider.key)
        .eq("lease", state.lease),
    );
  async function persist(
    seed: Pick<Normalized, "external_id" | "source_url">,
    useAi = false,
  ) {
    let record = await latestNotice(provider, seed, now);
    if (useAi && aiBudget > 0 && process.env.RADAR_AI_ENABLED === "true") {
      aiBudget--;
      record = await interpretRequest(record);
    }
    const result = await db
      .from("radar_opportunities")
      .upsert(record, { onConflict: "workspace_id,source,external_id" });
    checked(result);
    stored++;
  }
  try {
    const due = checked(
      await db
        .from("radar_opportunities")
        .select("id,external_id,source_url")
        .eq("source", provider.key)
        .eq("status", "open")
        .or("deadline.is.null,deadline.gt." + now)
        .lt("verified_at", new Date(Date.now() - day).toISOString())
        .order("verified_at")
        .limit(4),
    );
    for (const seed of due || []) {
      try {
        await persist(seed);
      } catch (error) {
        if (
          error instanceof ProviderFailure &&
          [404, 410].includes(error.status)
        ) {
          checked(
            await db
              .from("radar_opportunities")
              .update({
                source_status: "unavailable",
                status: "unknown",
                verified_at: now,
              })
              .eq("id", seed.id),
          );
          continue;
        }
        throw error;
      }
    }
    let cursor: string | null = state.cursor_token;
    for (let i = 0; i < 3; i++) {
      const page = await provider.search(
        state.window_from,
        state.window_to,
        cursor,
      );
      const candidates = provider.deduplicate(
        page.releases
          .map((raw) => provider.normalize(raw, now))
          .filter((x): x is Normalized => x !== null && !!x.service),
      );
      const cached = candidates.length
        ? checked(
            await db
              .from("radar_opportunities")
              .select("external_id,updated_source_at")
              .eq("source", provider.key)
              .is("workspace_id", null)
              .in(
                "external_id",
                candidates.map((r) => r.external_id),
              ),
          ) || []
        : [];
      const revisions = new Map(
        cached.map((r) => [r.external_id, Date.parse(r.updated_source_at)]),
      );
      for (const seed of candidates) {
        if (
          (revisions.get(seed.external_id) || 0) >=
          Date.parse(seed.updated_source_at || "")
        )
          continue;
        if (Date.now() >= stopAt) {
          await finish({
            lease: null,
            lease_until: null,
            retry_at: new Date(Date.now() + 60_000).toISOString(),
          });
          return { status: "catching up", stored };
        }
        try {
          await persist(seed, true);
        } catch (error) {
          if (!(
            error instanceof ProviderFailure &&
            [404, 410].includes(error.status)
          ))
            throw error;
        }
      }
      cursor = page.next;
      await finish(
        cursor
          ? { cursor_token: cursor, last_success: now, last_error: null }
          : {
              cursor_token: null,
              window_from: null,
              window_to: null,
              watermark: state.window_to,
              last_success: now,
              last_error: null,
            },
      );
      if (!cursor) break;
    }
    await finish({
      lease: null,
      lease_until: null,
      retry_at: new Date(
        Date.now() + (cursor ? 60_000 : 15 * 60_000),
      ).toISOString(),
    });
    return { status: cursor ? "catching up" : "current", stored };
  } catch (error) {
    const message =
      error instanceof ProviderFailure
        ? "Official source returned HTTP " + error.status
        : "Source sync interrupted. Retrying the same page.";
    await finish({
      lease: null,
      lease_until: null,
      last_error: message,
      retry_at: new Date(
        Date.now() + provider.rateLimitHandling(error),
      ).toISOString(),
    });
    return { status: "retry scheduled", stored };
  }
}
async function digest() {
  const db = service(),
    now = Date.now();
  const due = checked(
    await db
      .from("radar_searches")
      .select("id,workspace_id,filters,next_run,workspaces!inner(preferences)")
      .neq("frequency", "off")
      .lte("next_run", new Date(now).toISOString())
      .order("next_run")
      .limit(25),
  );
  let alerts = 0;
  const published = due?.length ? await publicActiveRows(now) : [];
  const workspaces = new Map<string, Awaited<ReturnType<typeof radarPool>>>();
  for (const search of due || []) {
    const prefs = Array.isArray(search.workspaces)
      ? search.workspaces[0]
      : search.workspaces;
    let pool = workspaces.get(search.workspace_id);
    if (!pool) {
      pool = await radarPool(search.workspace_id, now, published);
      workspaces.set(search.workspace_id, pool);
    }
    const filters = filtersSchema.parse(search.filters),
      services = servicesFor({ preferences: prefs?.preferences || {} });
    const found = pool.rows.filter(
      (o) =>
        activeRequest(o, now) &&
        matches(
          o,
          filters,
          services,
          pool.marks.get(o.id)?.saved || false,
          now,
        ),
    );
    const entries = found.flatMap((o) => {
      const candidates = [];
      if (now - Date.parse(o.created_at) <= 7 * day)
        candidates.push({
          id: o.id,
          kind: "new",
          message: "New match: " + o.title + " · " + o.source_url,
        });
      if (o.deadline && Date.parse(o.deadline) - now <= 3 * day)
        candidates.push({
          id: o.id,
          kind: "deadline",
          message:
            "Due " +
            o.deadline.slice(0, 10) +
            ": " +
            o.title +
            " · " +
            o.source_url,
        });
      return candidates;
    });
    alerts += Number(
      checked(
        await db.rpc("radar_finish_digest", {
          sid: search.id,
          due: search.next_run,
          matches: entries,
        }),
      ) || 0,
    );
  }
  return alerts;
}
async function emailAlerts() {
  const key = process.env.RESEND_API_KEY,
    from = process.env.EMAIL_FROM;
  if (!key || !from) return { configured: false, sent: 0 };
  const db = service(),
    messages = checked(
      await db
        .from("radar_mail")
        .select(
          "id,body,radar_searches!inner(id,name,workspace_id,email_enabled,frequency,workspaces!inner(owner_id))",
        )
        .is("sent_at", null)
        .gt("created_at", new Date(Date.now() - 23 * 3600_000).toISOString())
        .order("created_at")
        .limit(15),
    );
  let sent = 0;
  for (const msg of messages || []) {
    const s = Array.isArray(msg.radar_searches)
      ? msg.radar_searches[0]
      : msg.radar_searches;
    const w = Array.isArray(s.workspaces) ? s.workspaces[0] : s.workspaces;
    const plan = checked(await db.rpc("active_plan", { wid: s.workspace_id }));
    if (
      !s.email_enabled ||
      s.frequency === "off" ||
      (Array.isArray(plan) ? plan[0] : plan)?.id === "free"
    ) {
      checked(await db.from("radar_mail").delete().eq("id", msg.id));
      continue;
    }
    const user = await db.auth.admin.getUserById(w.owner_id);
    if (!user.data.user?.email || !user.data.user.email_confirmed_at) continue;
    const unsubscribe = unsubscribeUrl(s.id);
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": "radar/" + msg.id,
      },
      body: JSON.stringify({
        from,
        to: [user.data.user.email],
        subject: "SiteToPitch · Buyer Radar digest",
        text:
          s.name +
          "\n\n" +
          msg.body +
          "\n\nOpen Radar: " +
          appUrl() +
          "/dashboard/radar\nStop emails: " +
          unsubscribe,
        headers: {
          "List-Unsubscribe": "<" + unsubscribe + ">",
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
    });
    if (result.ok) {
      checked(
        await db
          .from("radar_mail")
          .update({ sent_at: new Date().toISOString() })
          .eq("id", msg.id),
      );
      sent++;
    }
  }
  return { configured: true, sent };
}
export async function syncRadar() {
  const source = await ingest(ukProcurement);
  const alerts = await digest();
  return { source, alerts, email: await emailAlerts() };
}

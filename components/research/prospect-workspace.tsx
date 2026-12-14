"use client";
import { LeadLink as Link } from "@/components/workspace/lead-navigation";
import { useEffect, useState } from "react";
import {
  Badge,
  Field,
  Heading,
  Loading,
  Panel,
  Submit,
  Table,
  useResource,
  useTask,
} from "../workspace/ui";
import {
  action,
  api,
  dateLabel,
  downloadFile,
  safeHttp,
} from "../workspace/client";
import { useWorkspace } from "../workspace/shell";
import {
  supportedStages,
  type ResearchContact,
  type ComparisonReport,
} from "@/lib/research/intelligence";
import { LeadFollowUp, MonitorLead } from "./lead-follow-up";
import { AdvertisingEvidence } from "./advertising-evidence";
import { useLeadResearch } from "../workspace/lead-research";
import { QuickPitch } from "../workspace/quick-pitch";
import { mapsLink, whatsappLink } from "@/lib/discovery/lead";
import type { Prospect } from "../workspace/types";
import type { Opportunity } from "@/lib/discovery/types";
type SponsoredObservation = Pick<
  Opportunity,
  "id" | "location" | "checkedAt" | "evidence"
>;
const adSourceLabels: Record<string, string> = {
  "Sponsored Google Search result": "View localized Google results",
  "Sponsored ad link": "Open sponsored ad link",
  "Ad creative": "View ad creative",
  "Advertised destination": "Open advertised destination",
  "Landing-page check": "Open checked landing page",
};
type RecordRow = {
  id: string;
  title?: string;
  name?: string;
  status?: string;
  url?: string;
  body?: string;
  format?: string;
  created_at: string;
};
type Detail = {
  prospect: Prospect & {
    follow_up_at: string | null;
    last_contact_check: string | null;
  };
  source: string | null;
  sponsoredAds?: SponsoredObservation[];
  contacts: (ResearchContact & { id: string })[];
  scores: { label: string; value: number | null; reason: string }[];
  radar: {
    title: string;
    url: string;
    classification: string;
    evidence: string;
  }[];
  technologies: { name: string; evidence: string; confidence?: string }[];
  observedAt: string | null;
  reviewedUrl: string | null;
  findings: {
    id: string;
    title: string;
    evidence: string;
    recommendation: string;
    service: string;
    pageUrl: string;
  }[];
  audits: RecordRow[];
  designs: RecordRow[];
  proposals: RecordRow[];
  drafts: RecordRow[];
  videos?: { auditId: string }[];
  notes: RecordRow[];
  reports: { id: string; created_at: string; report: ComparisonReport }[];
};

export function ProspectWorkspace({
  id,
  initialTab,
}: {
  id: string;
  initialTab?: string;
}) {
  const embedded = initialTab !== undefined;
  const [tab, setTab] = useState(
    initialTab === "contacts"
      ? "Contacts"
      : initialTab === "activity"
        ? "Activity"
        : ["comparison", "ads", "technology"].includes(initialTab || "")
          ? "Analysis"
          : "Overview",
  );
  const research = useLeadResearch();
  const [historyPage, setHistoryPage] = useState(1);
  const path = "/api/research/" + id,
    resource = useResource<Detail>(path + "?page=" + historyPage),
    task = useTask();
  const { data: workspace, reload } = useWorkspace(),
    [peers, setPeers] = useState<string[]>([]),
    [query, setQuery] = useState(""),
    [picks, setPicks] = useState<{ id: string; name: string }[]>([]);
  const [search, setSearch] = useState("");
  const candidates = useResource<{
    items: {
      id: string;
      name: string;
      url: string | null;
      analyzed_at?: string | null;
    }[];
  }>(
    !embedded || tab === "Analysis"
      ? "/api/research?q=" + encodeURIComponent(search)
      : "",
  );
  const d = resource.data;
  const profileId = d?.prospect.id;
  const automatic = useResource<{ report: ComparisonReport | null }>(
    tab === "Analysis" && d?.observedAt && workspace.workspace.plan !== "free"
      ? path + "?comparison=preview"
      : "",
  );
  const preview = automatic.data?.report;
  useEffect(() => {
    if (
      !embedded &&
      profileId &&
      /^#(?:comparison|contacts|technology|ads)$/.test(window.location.hash)
    )
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [profileId, embedded]);
  if (!d) return <Loading error={resource.error} retry={resource.reload} />;
  const p = d.prospect;
  async function mutate(body: object, message: string) {
    await api(path, body);
    const extra =
      "action" in body && body.action === "website"
        ? await research.check(id)
        : "";
    resource.reload();
    reload();
    return [message, extra].filter(Boolean).join(" ");
  }
  const currentDrafts = d.proposals.filter((x) => x.status === "draft");
  const history = [
    ...d.audits.map((x) => ({
      ...x,
      entry: "Audit · " + x.status,
      href: "/dashboard/audits/" + x.id,
    })),
    ...d.designs.map((x) => ({
      ...x,
      entry: x.title || "Redesign",
      href: "/dashboard/redesigns/" + x.id,
    })),
    ...d.proposals.map((x) => ({
      ...x,
      entry: x.title || "Proposal",
      href: "/dashboard/proposals/" + x.id,
    })),
    ...d.reports.map((x) => ({
      ...x,
      entry: "Competitor comparison",
      href: "#comparison",
    })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      <Heading
        title={p.name}
        description={[p.industry, p.location, d.source]
          .filter(Boolean)
          .join(" · ")}
      >
        <div className="wk-inline">
          {!embedded && (
            <Link
              className="wk-secondary"
              href="/dashboard/leads?view=pipeline"
            >
              All prospects
            </Link>
          )}
          {p.url &&
            (embedded && d.audits[0] && tab !== "Analysis" ? (
              <Link
                className="wk-secondary"
                href={"/dashboard/audits/" + d.audits[0].id}
              >
                View audit
              </Link>
            ) : (
              <Link
                className="wk-secondary"
                href={
                  "/dashboard/audits/new?" +
                  new URLSearchParams({ prospect: id, name: p.name })
                }
              >
                Review audit · 1 credit
              </Link>
            ))}
          {d.proposals[0] && (
            <Link
              className="wk-primary"
              href={"/dashboard/proposals/" + d.proposals[0].id}
            >
              Open pitch
            </Link>
          )}
          {(!d.proposals.length || !embedded || tab === "Activity") && (
            <QuickPitch name={p.name} website={p.url} prospectId={p.id} />
          )}
        </div>
      </Heading>
      {embedded && (
        <nav className="wk-tabs ld-profile-tabs" aria-label="Lead details">
          {["Overview", "Contacts", "Analysis", "Activity"].map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {name}
              {name === "Contacts" && d.contacts.length > 0
                ? " (" + d.contacts.length + ")"
                : ""}
            </button>
          ))}
        </nav>
      )}
      {task.feedback}
      <div className="ld-group" hidden={embedded && tab !== "Overview"}>
        <Panel title="Business profile" accessory={<Badge>{p.status}</Badge>}>
          {initialTab === "follow-up" && (
            <LeadFollowUp p={p} refresh={resource.reload} />
          )}
          <div className="wk-inline">
            {p.location && (
              <a
                className="wk-text-link"
                href={mapsLink({ name: p.name, location: p.location })}
                target="_blank"
                rel="noreferrer"
              >
                Google Maps ↗
              </a>
            )}
            {!p.url && <span className="ld-warning">Website unverified</span>}
            {p.url && (
              <a
                className="wk-text-link"
                href={safeHttp(p.url)}
                target="_blank"
                rel="noreferrer"
              >
                {p.url} ↗
              </a>
            )}
          </div>
          {p.contact && <p>{p.contact}</p>}
          {embedded && d.contacts.length > 0 && (
            <button className="wk-text-link" onClick={() => setTab("Contacts")}>
              {d.contacts.length} saved contact
              {d.contacts.length === 1 ? "" : "s"} · View details
            </button>
          )}
          {!p.url && (
            <form
              className="wk-inline wk-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void task.run(() =>
                  mutate(
                    { action: "website", url: f.get("url") },
                    "Website saved.",
                  ),
                );
              }}
            >
              <Field label="Verified business website">
                <input name="url" type="url" placeholder="https://" required />
              </Field>
              <Submit busy={task.busy}>Save website</Submit>
            </form>
          )}
          <form
            key={p.status + p.tags?.join(",")}
            className="wk-form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              void task.run(async () => {
                await action("prospect-update", {
                  id,
                  status: f.get("stage"),
                  tags: String(f.get("tags"))
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                  notes: String(f.get("note")).trim() || undefined,
                });
                resource.reload();
                reload();
                form.querySelector("textarea")!.value = "";
                return "Prospect updated.";
              });
            }}
          >
            <div className="wk-two">
              <Field label="Pipeline stage">
                <select name="stage" defaultValue={p.status}>
                  {supportedStages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Tags, separated by commas">
                <input name="tags" defaultValue={p.tags?.join(", ")} />
              </Field>
            </div>
            <Field label="Add a note">
              <textarea name="note" rows={2} maxLength={5000} />
            </Field>
            <div>
              <Submit busy={task.busy}>Save profile</Submit>
            </div>
          </form>
          {initialTab !== "follow-up" && (
            <LeadFollowUp p={p} refresh={resource.reload} />
          )}
          {d.notes.map((n) => (
            <p className="wk-note" key={n.id}>
              {dateLabel(n.created_at)} · {n.body}
            </p>
          ))}
        </Panel>
      </div>
      <div className="ld-group" hidden={embedded && tab !== "Analysis"}>
        <Panel title="Opportunity evidence">
          {d.audits[0] && (
            <Link
              className="wk-text-link"
              href={"/dashboard/audits/" + d.audits[0].id}
            >
              Open latest audit · {d.audits[0].status}
            </Link>
          )}
          {d.findings[0]?.service && (
            <p className="wk-note">
              Suggested service · {d.findings[0].service}
            </p>
          )}
          <div className="wk-metrics">
            {d.scores.map((s) => (
              <div className="wk-metric" key={s.label}>
                <span>{s.label}</span>
                <strong>
                  {s.value === null ? "Unknown" : s.value + "/100"}
                </strong>
                <small>{s.reason}</small>
              </div>
            ))}
          </div>
          {d.findings.slice(0, 3).map((f) => (
            <details key={f.id}>
              <summary>
                {f.title} · {f.service}
              </summary>
              <p>{f.evidence}</p>
              <p>{f.recommendation}</p>
              <a href={safeHttp(f.pageUrl)} target="_blank" rel="noreferrer">
                Reviewed page ↗
              </a>
            </details>
          ))}
          {d.radar.map((r) => (
            <p key={r.url}>
              <a href={safeHttp(r.url)} target="_blank" rel="noreferrer">
                {r.title} ↗
              </a>{" "}
              · {r.classification}
              <br />
              {r.evidence}
            </p>
          ))}
        </Panel>
        {!!d.sponsoredAds?.length && (
          <div id="ads">
            <Panel title="Saved ad observations">
              {d.sponsoredAds.map((ad, index) => (
                <details key={ad.id} open={index === 0}>
                  <summary>
                    {ad.location} ·{" "}
                    <time dateTime={ad.checkedAt}>
                      {dateLabel(ad.checkedAt)}
                    </time>
                  </summary>
                  <dl>
                    {ad.evidence.map((e, i) => {
                      const url = safeHttp(e.url);
                      const firstLink =
                        url &&
                        ad.evidence.findIndex((v) => v.url === e.url) === i;
                      return (
                        <div key={e.label + i}>
                          <dt>
                            <strong>{e.label}</strong>
                          </dt>
                          <dd>
                            {e.detail}{" "}
                            {firstLink && (
                              <a
                                href={url}
                                target="_blank"
                                rel="noreferrer sponsored"
                              >
                                {Object.hasOwn(adSourceLabels, e.label)
                                  ? adSourceLabels[e.label]
                                  : "View observation source"}{" "}
                                ↗
                              </a>
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </details>
              ))}
            </Panel>
          </div>
        )}
        {embedded && <AdvertisingEvidence p={p} />}
      </div>
      <div id="contacts" hidden={embedded && tab !== "Contacts"}>
        <Panel title="Business contacts">
          <p className="wk-note">
            Check the business homepage and its linked contact page for
            published business mailboxes, phone numbers and company profiles.
            Publication does not establish email consent.
          </p>
          <div className="wk-inline">
            <button
              className="wk-primary"
              disabled={!p.url || task.busy}
              onClick={() =>
                task.run(async () => {
                  const r = await api<{ count: number }>(path, {
                    action: "enrich",
                  });
                  resource.reload();
                  return r.count + " sourced contacts saved.";
                })
              }
            >
              Check business website
            </button>
            <button
              className="wk-secondary"
              disabled={!d.contacts.length || task.busy}
              onClick={() =>
                task.run(() =>
                  downloadFile(
                    path + "?export=contacts",
                    "business-contacts.csv",
                  ),
                )
              }
            >
              Export contacts
            </button>
          </div>
          {p.last_contact_check && (
            <small>Last checked {dateLabel(p.last_contact_check)}</small>
          )}
          {d.contacts.map((c) => (
            <div className="wk-rec" key={c.id}>
              <strong>
                {c.kind === "social" && whatsappLink(c.value) ? (
                  <a
                    className="wk-text-link"
                    href={whatsappLink(c.value)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp · {c.value}
                  </a>
                ) : c.kind === "email" ? (
                  <a
                    className="wk-text-link"
                    href={
                      "mailto:" +
                      encodeURIComponent(c.value).replace("%40", "@")
                    }
                  >
                    {c.value}
                  </a>
                ) : c.kind === "phone" ? (
                  <a
                    className="wk-text-link"
                    href={"tel:" + c.value.replace(/[^0-9+]/g, "")}
                  >
                    {c.value}
                  </a>
                ) : c.kind === "social" ? (
                  <a
                    className="wk-text-link"
                    target="_blank"
                    rel="noreferrer"
                    href={safeHttp(c.value)}
                  >
                    {c.value} ↗
                  </a>
                ) : (
                  c.value
                )}
              </strong>
              <p>
                {c.kind.replace("_", " ")} · {c.verification} ·{" "}
                {dateLabel(c.observed_at)} ·{" "}
                <a
                  href={safeHttp(c.source_url)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Source ↗
                </a>
              </p>
              <div className="wk-inline">
                {[false, true].map((s) => (
                  <button
                    key={String(s)}
                    className="wk-text-link"
                    disabled={task.busy}
                    onClick={() =>
                      task.run(() =>
                        mutate(
                          { action: "remove", id: c.id, suppress: s },
                          s
                            ? "Contact suppressed across this workspace."
                            : "Contact deleted.",
                        ),
                      )
                    }
                  >
                    {s ? "Suppress across workspace" : "Delete contact"}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <details>
            <summary>Add a sourced business contact</summary>
            <form
              className="wk-form"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  f = new FormData(form);
                void task.run(async () => {
                  const r = await api<{ count: number }>(path, {
                    action: "contact",
                    kind: f.get("kind"),
                    value: f.get("value"),
                    source: f.get("source"),
                  });
                  resource.reload();
                  form.reset();
                  return r.count
                    ? "Contact recorded."
                    : "Contact is suppressed.";
                });
              }}
            >
              <div className="wk-two">
                <Field label="Contact type">
                  <select name="kind">
                    <option value="email">Business email</option>
                    <option value="phone">Business phone</option>
                    <option value="decision_maker">
                      Public business representative
                    </option>
                  </select>
                </Field>
                <Field label="Published name or business contact">
                  <input required name="value" maxLength={160} />
                </Field>
              </div>
              <Field label="Public source URL">
                <input
                  name="source"
                  type="url"
                  required
                  placeholder="https://"
                />
              </Field>
              <div>
                <Submit busy={task.busy}>Record contact</Submit>
              </div>
            </form>
          </details>
        </Panel>
      </div>
      <div className="ld-group" hidden={embedded && tab !== "Analysis"}>
        <MonitorLead p={p} />
        <div id="technology">
          <Panel title="Technology evidence">
            {d.technologies.length ? (
              d.technologies.map((t) => (
                <p key={t.name}>
                  <b>{t.name}</b> · Observed signature <code>{t.evidence}</code>{" "}
                  · {t.confidence || "Unrated"} confidence
                </p>
              ))
            ) : (
              <p>
                Platform unknown. Complete a website audit to check for public
                technology signatures.
              </p>
            )}
            {d.observedAt && (
              <small>
                {dateLabel(d.observedAt)} ·{" "}
                <a
                  href={safeHttp(d.reviewedUrl || "")}
                  target="_blank"
                  rel="noreferrer"
                >
                  Reviewed page ↗
                </a>
              </small>
            )}
          </Panel>
        </div>
        <div id="comparison">
          <Panel title="Competitor gap analysis">
            {preview && (
              <div className="ld-preview">
                <h3>Suggested comparison</h3>
                <p>
                  Other audited businesses in {p.industry} ·{" "}
                  {preview.sites
                    .slice(1)
                    .map((s) => s.name)
                    .join(", ")}
                </p>
                <p>
                  {preview.weaknesses[0] ||
                    preview.recommendations[0] ||
                    "No measurable gap found in these audits."}
                </p>
                <button
                  className="wk-secondary"
                  disabled={task.busy}
                  onClick={() =>
                    task.run(() =>
                      mutate(
                        {
                          action: "compare",
                          peers: preview.sites.slice(1).map((s) => s.id),
                        },
                        "Comparison saved.",
                      ),
                    )
                  }
                >
                  Save comparison
                </button>
              </div>
            )}
            {automatic.error && (
              <p className="wk-note">
                Automatic comparison unavailable. Select audited websites below.
              </p>
            )}
            <p>
              Choose up to three audited competitors serving the same market.
              The comparison reuses completed audits and shows each observation
              date.
            </p>
            <form
              className="wk-form"
              onSubmit={(e) => {
                e.preventDefault();
                setSearch(query.trim());
              }}
            >
              <div className="wk-inline">
                <Field label="Find competitors in your workspace">
                  <input
                    value={query}
                    maxLength={100}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </Field>
                <button className="wk-secondary">Search prospects</button>
              </div>
            </form>
            <div className="wk-form">
              {(candidates.data?.items || [])
                .filter((c) => c.id !== id && c.url)
                .slice(0, 12)
                .map((c) => (
                  <div key={c.id} className="wk-inline">
                    <label className="wk-check">
                      <input
                        type="checkbox"
                        checked={peers.includes(c.id)}
                        disabled={
                          c.analyzed_at === null ||
                          (!peers.includes(c.id) && peers.length >= 3)
                        }
                        onChange={(e) => {
                          const v = e.target.checked;
                          setPeers((prev) =>
                            v
                              ? [...prev, c.id]
                              : prev.filter((x) => x !== c.id),
                          );
                          setPicks((prev) =>
                            v
                              ? [...prev, c]
                              : prev.filter((x) => x.id !== c.id),
                          );
                        }}
                      />
                      {c.name}
                    </label>
                    {c.analyzed_at === null && (
                      <Link
                        className="wk-text-link"
                        href={
                          "/dashboard/audits/new?" +
                          new URLSearchParams({ prospect: c.id, name: c.name })
                        }
                      >
                        Audit website · 1 credit
                      </Link>
                    )}
                  </div>
                ))}
            </div>
            {picks.length > 0 && (
              <p>
                Selected · {picks.map((p) => p.name).join(", ")}{" "}
                <button
                  type="button"
                  className="wk-text-link"
                  onClick={() => {
                    setPeers([]);
                    setPicks([]);
                  }}
                >
                  Clear selection
                </button>
              </p>
            )}
            <button
              className="wk-primary"
              disabled={
                task.busy ||
                !peers.length ||
                !p.url ||
                workspace.workspace.plan === "free"
              }
              onClick={() =>
                task.run(() =>
                  mutate({ action: "compare", peers }, "Comparison saved."),
                )
              }
            >
              Compare websites
            </button>
            {workspace.workspace.plan === "free" && (
              <p>
                <Link href="/dashboard/billing">
                  Compare paid workspace plans
                </Link>{" "}
                to build competitor reports.
              </p>
            )}
            <details>
              <summary>Add a competitor website</summary>
              <form
                className="wk-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void task.run(async () => {
                    const name = String(f.get("name")).trim();
                    await action("prospect", {
                      name,
                      url: f.get("url"),
                      industry: p.industry || undefined,
                      location: p.location || undefined,
                    });
                    setSearch(name);
                    setQuery(name);
                    candidates.reload();
                    reload();
                    return "Competitor saved. Review its website audit before comparing.";
                  });
                }}
              >
                <div className="wk-two">
                  <Field label="Competitor name">
                    <input required maxLength={100} name="name" />
                  </Field>
                  <Field label="Competitor website">
                    <input required type="url" name="url" />
                  </Field>
                </div>
                <div>
                  <Submit busy={task.busy}>Save competitor</Submit>
                </div>
              </form>
            </details>
            {d.reports.map((r) => (
              <details key={r.id} open={d.reports[0].id === r.id}>
                <summary>
                  {r.report.sites.map((s) => s.name).join(" · ")} ·{" "}
                  {dateLabel(r.created_at)}
                </summary>
                <p>{r.report.pitch}</p>
                {r.report.sites
                  .filter((s) => s.reviewEvidence)
                  .map((s) => (
                    <p key={s.id} className="wk-note">
                      {s.name} public reviews ·{" "}
                      {dateLabel(s.reviewEvidence?.date)} ·{" "}
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={safeHttp(s.reviewEvidence?.url)}
                      >
                        Listing source ↗
                      </a>
                      . Directory review counts stay in your workspace.
                    </p>
                  ))}
                <Table
                  head={["Observation", ...r.report.sites.map((s) => s.name)]}
                >
                  {r.report.rows.map((row) => (
                    <tr key={row.label}>
                      <td>{row.label}</td>
                      {row.values.map((cell, i) => (
                        <td key={i}>{cell ?? "Unknown"}</td>
                      ))}
                    </tr>
                  ))}
                </Table>
                {r.report.sites.map((s) => (
                  <p className="wk-note" key={s.id}>
                    {s.name} · {dateLabel(s.date)} ·{" "}
                    <a href={safeHttp(s.url)} target="_blank" rel="noreferrer">
                      Reviewed page ↗
                    </a>
                  </p>
                ))}
                {[
                  ["Advantages", r.report.advantages],
                  ["Gaps", r.report.weaknesses],
                  ["Priority improvements", r.report.recommendations],
                  ["Suggested services", r.report.packages],
                ].map(([label, items]) => (
                  <div key={String(label)}>
                    <b>{label}</b>
                    <p>
                      {(items as string[]).join(" ") ||
                        "No comparable evidence."}
                    </p>
                  </div>
                ))}
                {currentDrafts.length > 0 && (
                  <form
                    className="wk-inline"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const proposalId = new FormData(e.currentTarget).get(
                        "proposal",
                      );
                      void task.run(() =>
                        mutate(
                          { action: "attach", reportId: r.id, proposalId },
                          "Comparison added to the draft.",
                        ),
                      );
                    }}
                  >
                    <Field label="Proposal draft">
                      <select name="proposal">
                        {currentDrafts.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.title}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Submit busy={task.busy}>Include in proposal</Submit>
                  </form>
                )}
              </details>
            ))}
          </Panel>
        </div>
      </div>
      <div hidden={embedded && tab !== "Activity"}>
        <Panel title="Sales activity">
          {(historyPage > 1 ||
            [
              d.audits,
              d.proposals,
              d.reports,
              d.designs,
              d.drafts,
              d.notes,
            ].some((items) => items.length >= 40)) && (
            <div className="wk-inline">
              <button
                className="wk-secondary"
                disabled={historyPage === 1}
                onClick={() => setHistoryPage((n) => n - 1)}
              >
                Newer records
              </button>
              <span>Page {historyPage}</span>
              <button
                className="wk-secondary"
                disabled={
                  ![
                    d.audits,
                    d.proposals,
                    d.reports,
                    d.designs,
                    d.drafts,
                    d.notes,
                  ].some((items) => items.length >= 40)
                }
                onClick={() => setHistoryPage((n) => n + 1)}
              >
                Older records
              </button>
            </div>
          )}
          {history.length ? (
            history.map((r) => (
              <p key={r.href + r.id}>
                {embedded && r.href === "#comparison" ? (
                  <button
                    className="wk-text-link"
                    onClick={() => setTab("Analysis")}
                  >
                    {r.entry}
                  </button>
                ) : (
                  <Link href={r.href}>{r.entry}</Link>
                )}{" "}
                · {dateLabel(r.created_at)}
              </p>
            ))
          ) : (
            <p>
              Audits, redesigns, comparisons and proposals will appear here.
            </p>
          )}
          {d.videos?.map((v) => (
            <p key={v.auditId}>
              <Link href={"/dashboard/videos?auditId=" + v.auditId}>
                Open saved video pitch
              </Link>
            </p>
          ))}
          {d.drafts.map((x) => (
            <details key={x.id}>
              <summary>
                {x.format} · {dateLabel(x.created_at)}
              </summary>
              <p style={{ whiteSpace: "pre-line" }}>{x.body}</p>
            </details>
          ))}
        </Panel>
      </div>
    </>
  );
}

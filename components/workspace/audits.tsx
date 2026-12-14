"use client";
import { useState } from "react";
import { LeadLink as Link } from "./lead-navigation";
import Image from "next/image";
import { useLeadRouter } from "./lead-navigation";
import {
  ArrowRight,
  Clipboard,
  FileText,
  Globe,
  LayoutTemplate,
  Plus,
  ScanLine,
} from "lucide-react";
import { useWorkspace } from "./shell";
import { action, api, dateLabel, label, safeHttp } from "./client";
import {
  Heading,
  Panel,
  Field,
  Submit,
  useTask,
  useResource,
  Table,
  Empty,
  Loading,
  Badge,
  Metric,
} from "./ui";
import type { Audit, Finding } from "./types";
import type { AuditResult } from "@/lib/intelligence/types";
import {executiveSummary,findingArea} from "@/lib/research/intelligence";

export function Audits() {
  const { data } = useWorkspace();
  return (
    <>
      <Heading
        title="Website audits"
        description="Review website evidence, opportunity scores, and sales recommendations."
      >
        <Link className="wk-primary" href="/dashboard/audits/new">
          <Plus size={16} />
          New audit
        </Link>
      </Heading>
      <Panel title="Audit history">
        {data.audits.length ? (
          <Table head={["Website", "Status", "Requested", ""]}>
            {data.audits.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link href={"/dashboard/audits/" + a.id}>{a.url}</Link>
                </td>
                <td>
                  <Badge>{label(a.status)}</Badge>
                </td>
                <td>{dateLabel(a.created_at)}</td>
                <td>
                  <Link
                    href={"/dashboard/audits/" + a.id}
                    aria-label={"Open audit for " + a.url}
                  >
                    <ArrowRight size={16} />
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty
            title="No website audits yet"
            href="/dashboard/audits/new"
            cta="Run your first audit"
          >
            Analyze a prospect’s website to gather evidence for your pitch.
          </Empty>
        )}
      </Panel>
    </>
  );
}
export function NewAudit({ initialProspect = "", initialName = "" }: { initialProspect?: string; initialName?: string }) {
  const { data, reload } = useWorkspace(),
    task = useTask(),
    router = useLeadRouter(),
    [prospect, setProspect] = useState(initialProspect);
  return (
    <>
      <Heading
        title="New website audit"
        description="Analyze a public website to find evidence-backed opportunities."
      />
      <div className="wk-columns">
        <Panel title="Website to analyze">
          <form
            className="wk-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void task.run(async () => {
                const result = await action<{ id: string }>(
                  "audit",
                  prospect ? { prospectId: prospect } : { url: f.get("url") },
                );
                reload();
                router.push("/dashboard/audits/" + result.id);
              });
            }}
          >
            {(data.prospects.length > 0 || initialProspect) && (
              <Field label="Choose a prospect">
                <select
                  value={prospect}
                  onChange={(e) => setProspect(e.target.value)}
                >
                  <option value="">Enter a new website</option>
                  {initialProspect && !data.prospects.some((p) => p.id === initialProspect) && (
                    <option value={initialProspect}>{initialName || "Selected prospect"}</option>
                  )}
                  {data.prospects.filter(p=>p.url).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.url}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {!prospect && (
              <Field label="Website URL" icon={Globe} hint="Paste a public homepage or a specific service page.">
                <input
                  required
                  name="url"
                  inputMode="url"
                  autoComplete="url"
                  spellCheck={false}
                  placeholder="example.com"
                  autoCapitalize="none"
                />
              </Field>
            )}
            {task.feedback}
            <div className="wk-inline">
              <Submit busy={task.busy}>
                <ScanLine size={16} />
                Start audit
              </Submit>
              <small>1 sales package credit</small>
            </div>
          </form>
        </Panel>
        <Panel title="Your sales package">
          <div className="wk-feature">
            <Globe />
            <div>
              <b>Website analysis</b>
              <p>
                Collect observable signals across SEO, speed, and conversion.
              </p>
            </div>
          </div>
          <div className="wk-feature">
            <LayoutTemplate />
            <div>
              <b>Redesign concept</b>
              <p>Illustrate a proposed homepage using the audit findings.</p>
            </div>
          </div>
          <div className="wk-feature">
            <FileText />
            <div>
              <b>Client proposal</b>
              <p>Build and share a proposal for this prospect.</p>
            </div>
          </div>
          <p className="wk-note">
            {data.credits.allowance + data.credits.extra} package credits
            available
          </p>
        </Panel>
      </div>
    </>
  );
}
export function Findings({ items }: { items: Finding[] }) {
  return items.length ? (
    <div className="wk-findings">
      {items.map((f, i) => (
        <details key={f.id || i}>
          <summary>
            <Badge>{label(f.severity)}</Badge>
            <span>{f.title}</span>
          </summary>
          <dl>
            {[
              ["Observed evidence", f.evidence],
              ["Category", label(f.category)],
              ["Why it matters", f.explanation],
              ["Recommended action", f.recommendation],
              ["Suggested service", f.service],
              ["Confidence", f.confidence],
            ]
              .filter(([, val]) => val)
              .map(([key, val]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
          </dl>
          {safeHttp(f.pageUrl || f.page_url) && (
            <a
              href={safeHttp(f.pageUrl || f.page_url)}
              target="_blank"
              rel="noreferrer"
            >
              View observed page ↗
            </a>
          )}
        </details>
      ))}
    </div>
  ) : (
    <p className="wk-note">
      No findings were recorded within the audit limits.
    </p>
  );
}
export function Outreach({ auditId }: { auditId: string }) {
  const task = useTask(),
    [draft, setDraft] = useState(""), [draftId,setDraftId]=useState("");
  return (
    <Panel title="Outreach assistant">
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void task.run(async () => {
            const o = await action<{ body: string; id:string }>("outreach", {
              auditId,
              ...Object.fromEntries(f),
            });
            setDraft(o.body);
            setDraftId(o.id);
          });
        }}
      >
        <div className="wk-two">
          <Field label="Format">
            <select name="format">
              {[
                "Cold email introduction",
                "Follow-up email",
                "LinkedIn message",
                "Website redesign pitch",
                "SEO service pitch",
                "PPC landing page pitch",
                "Sales call talking points",
                "Meeting introduction",
                "Proposal follow-up",
                "RFP response outline",
              ].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </Field>
          <Field label="Tone">
            <select name="tone">
              {["Professional", "Friendly", "Direct", "Consultative"].map(
                (t) => (
                  <option key={t}>{t}</option>
                ),
              )}
            </select>
          </Field>
          <Field label="Pitch service"><input name="service" maxLength={100} placeholder="Use the highest-priority finding"/></Field>
          <Field label="Draft length"><select name="length" defaultValue="Standard">{["Short","Standard","Detailed"].map(v=><option key={v}>{v}</option>)}</select></Field>
        </div>
        <div>
          <Submit busy={task.busy}>Generate draft</Submit>
        </div>
        {draft && (
          <>
            <Field label="Outreach draft">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={7}
              />
            </Field>
            <div><button className="wk-secondary" type="button" disabled={task.busy||!draft.trim()} onClick={()=>task.run(async()=>{await api("/api/sales/drafts",{id:draftId,draft});return "Draft edits saved.";})}>Save edited draft</button></div>
            <button
              type="button"
              className="wk-secondary"
              onClick={() =>
                task.run(async () => {
                  await navigator.clipboard.writeText(draft);
                  return "Draft copied.";
                })
              }
            >
              <Clipboard size={15} />
              Copy draft
            </button>
            <button className="wk-secondary" type="button" disabled={!draft.trim()} onClick={()=>{
              const href=URL.createObjectURL(new Blob([draft],{type:"text/plain;charset=utf-8"}));
              const link=document.createElement("a");link.href=href;link.download="outreach-draft.txt";link.click();
              window.setTimeout(()=>URL.revokeObjectURL(href),1000);
            }}>Download draft</button>
          </>
        )}
        {task.feedback}
      </form>
    </Panel>
  );
}
export function AuditReport({ id }: { id: string }) {
  const { reload } = useWorkspace(),
    router = useLeadRouter(),
    task = useTask();
  const [poll, setPoll] = useState(true);
  type Detail = {
    audit: Audit & { result?: AuditResult };
    screenshot?: string | null;
    findings?: Finding[];
  };
  const view = useResource<Detail>(
    "/api/workspace/audits/" + id,
    poll ? 5000 : 0,
  );
  const a = view.data?.audit;
  if (!a) return <Loading error={view.error} retry={view.reload} />;
  if (poll && ["completed", "failed"].includes(a.status)) setPoll(false);
  const r = a.result;
  const generate = (kind: "redesign" | "proposal") =>
    task.run(async () => {
      const result = await action<{ id: string }>(kind, { auditId: id });
      reload();
      router.push(
        "/dashboard/" +
          (kind === "proposal" ? "proposals/" : "redesigns/") +
          result.id,
      );
    });
  return (
    <>
      <Heading title="Website audit" description={a.url}>
        <Badge>{label(a.status)}</Badge>
      </Heading>
      {a.status === "failed" ? (
        <Panel title="The audit could not finish">
          <p className="wk-alert error">
            {a.error || "The site could not be analyzed."}
          </p>
          <Link className="wk-secondary" href="/dashboard/audits/new">
            Start another audit
          </Link>
        </Panel>
      ) : !r ? (
        <Panel
          title={
            a.status === "queued" ? "Audit queued" : "Analysis in progress"
          }
        >
          <p className="wk-note">
            This view refreshes as the worker processes your website. You can
            leave and return to this audit.
          </p>
          {view.error && <p role="alert">{view.error}</p>}
        </Panel>
      ) : (
        <>
          <div className="wk-metrics three">
            <Metric
              label="Opportunity score"
              value={r.score.total + " / 100"}
            />
            <Metric label="Priority" value={label(r.score.label)} />
            <Metric label="Observed findings" value={r.findings.length} />
          </div>
          <Panel
            title="Executive summary"
            accessory={<Badge>{label(r.recommendations.source)}</Badge>}
          >
            <p>{executiveSummary(r)}</p>
            {r.recommendations.source==="AI inference" && <p>{r.recommendations.summary}</p>}
            {r.recommendations.opportunities.map((o, i) => (
              <div key={i} className="wk-rec">
                <strong>{o.action}</strong>
                <p>{o.impact}</p>
              </div>
            ))}
            <div className="wk-inline">
              <button
                disabled={task.busy}
                className="wk-primary"
                onClick={() => generate("redesign")}
              >
                <LayoutTemplate size={16} />
                Generate redesign
              </button>
              <button
                disabled={task.busy}
                className="wk-secondary"
                onClick={() => generate("proposal")}
              >
                <FileText size={16} />
                Create proposal
              </button>
            </div>
            {task.feedback}
          </Panel>
          <div className="wk-columns">
            <Panel title="Observed findings">
              {[...new Set(r.findings.map(findingArea))].map(area=><section key={area}><h3 className="wk-subtitle">{area}</h3><Findings items={r.findings.filter(f=>findingArea(f)===area).map(f=>({...f,page_url:f.pageUrl}))}/></section>)}
              {!r.findings.length&&<Findings items={[]}/>}
            </Panel>
            <Panel title="Score breakdown">
              <p className="wk-note">
                Prioritization score · Rules {r.score.version}
              </p>
              {r.score.factors.map((f) => (
                <div className="wk-factor" key={f.name}>
                  <div>
                    <b>{f.name}</b>
                    <small>
                      {f.points} / {f.max}
                    </small>
                  </div>
                  <progress max={f.max} value={f.points} />
                  <p>{f.reason}</p>
                </div>
              ))}
            </Panel>
          </div>
          <Panel title="Website intelligence">
            <p className="wk-note">Automated observations from this audit.</p>
            <div className="wk-two">
              <div>
                <h3>Detected technologies</h3>
                {r.technologies.length ? (
                  r.technologies.map((t) => (
                    <p key={t.name}>
                        <strong>{t.name}</strong> · {t.evidence} · {t.confidence || "Unrated"} confidence
                    </p>
                  ))
                ) : (
                  <p>No indicators detected in this capture.</p>
                )}
              </div>
              <div>
                <h3>Advertising evidence</h3>
                <Badge>{label(r.advertising.status)}</Badge>
                <p>{r.advertising.source}</p>
                <small>
                  {dateLabel(r.advertising.observedAt)} ·{" "}
                  {label(r.advertising.confidence)} confidence
                </small>
              </div>
            </div>
            {r.raw.performance && (
              <div className="wk-two">
                {Object.entries(r.raw.performance)
                  .filter(([, values]) => values && typeof values === "object")
                  .map(([device, values]) => (
                    <div key={device}>
                      <h3>{label(device)} performance</h3>
                      {Object.entries(values as object)
                        .filter(
                          ([, v]) =>
                            typeof v === "number" || typeof v === "string",
                        )
                        .map(([key, v]) => (
                          <p key={key}>
                            {label(key)} · {String(v)}
                          </p>
                        ))}
                    </div>
                  ))}
              </div>
            )}
            {view.data?.screenshot && (
              <Image
                unoptimized
                width={1024}
                height={720}
                className="wk-capture"
                alt="Captured prospect website"
                src={view.data.screenshot}
              />
            )}
            {r.limitations.length > 0 && (
              <details>
                <summary>Analysis limitations</summary>
                <ul>
                  {r.limitations.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>
          <Outreach auditId={id} />
        </>
      )}
    </>
  );
}

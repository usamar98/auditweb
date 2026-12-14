"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Download,
  List,
  PanelsTopLeft,
  Plus,
  Search,
} from "lucide-react";
import { useWorkspace } from "./shell";
import { QuickPitch } from "./quick-pitch";
import {
  Panel,
  Heading,
  Field,
  Submit,
  useTask,
  useResource,
  Badge,
  Table,
  Empty,
} from "./ui";
import { action, api, dateLabel, downloadFile, label, safeHttp } from "./client";
import {supportedStages} from "@/lib/research/intelligence";
import type { Prospect, ProspectSignals } from "./types";

export const stages = [...supportedStages];
function ProspectEditor({ p, close }: { p: Prospect; close: () => void }) {
  const [relevance,setRelevance]=useState<{matched:string[];absent:string[];observedAt:string;pageUrl:string;summary:string}|null>(null);
  const comparison=useTask();
  const { data, reload } = useWorkspace(),
    task = useTask(),
    router = useRouter();
  return (
    <Panel
      title={p.name || p.url || "Prospect"}
      accessory={
        <button className="wk-text-link" onClick={close}>
          Close details
        </button>
      }
    >
      <div className="wk-inline">
        <Link className="wk-primary" href={"/dashboard/prospects/"+p.id}>Open prospect workspace</Link>
        {p.url && <a href={safeHttp(p.url)} target="_blank" rel="noreferrer">
          {p.url} <ArrowUpRight size={13} />
        </a>}
        <Badge>{p.industry || "Industry unspecified"}</Badge>
        {p.location && <span>{p.location}</span>}
      </div>
      {p.contact && <p>{p.contact}</p>}
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void task.run(async () => {
            await action("prospect-update", {
              id: p.id,
              status: f.get("status"),
              tags: String(f.get("tags"))
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
              notes: String(f.get("notes")).trim() || undefined,
            });
            reload();
            return "Prospect updated.";
          });
        }}
      >
        <div className="wk-two">
          <Field label="Pipeline stage">
            <select name="status" defaultValue={p.status}>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tags" hint="Separate tags with commas.">
            <input name="tags" defaultValue={p.tags?.join(", ")} />
          </Field>
        </div>
        <Field label="Add a note">
          <textarea rows={2} name="notes" />
        </Field>
        {data.notes
          ?.filter((n) => n.prospect_id === p.id)
          .map((n) => (
            <p key={n.id} className="wk-note">
              {dateLabel(n.created_at)} · {n.body}
            </p>
          ))}
        <div className="wk-inline">
          <Submit busy={task.busy}>Save changes</Submit>
          <button
            type="button"
            className="wk-secondary"
            disabled={task.busy || !p.url}
            onClick={() =>
              task.run(async () => {
                const r = await action<{ id: string }>("audit", {
                  prospectId: p.id,
                });
                reload();
                router.push("/dashboard/audits/" + r.id);
              })
            }
          >
            Run website audit
          </button>
        </div>
        {task.feedback}
      </form>
      <h3 className="wk-subtitle">Website analysis</h3>
      {data.audits
        .filter((a) => a.prospect_id === p.id)
        .map((a) => (
          <p key={a.id}>
            <Link className="wk-text-link" href={"/dashboard/audits/" + a.id}>
              Audit from {dateLabel(a.created_at)} · {label(a.status)}{" "}
              <ArrowUpRight size={14} />
            </Link>
          </p>
        ))}
      <h3 className="wk-subtitle">Advertising evidence</h3>
      {data.evidence
        ?.filter((e) => e.prospect_id === p.id)
        .map((e) => (
          <div className="wk-rec" key={e.id}>
            <Badge>
              {e.confirmed ? "Manually confirmed" : "Source to review"}
            </Badge>
            <p>{e.evidence}</p>
            <small>
              {dateLabel(e.observed_at)} · {label(e.confidence)} confidence ·{" "}
              <a href={safeHttp(e.source)} target="_blank" rel="noreferrer">
                Source ↗
              </a>
            </small>
          </div>
        ))}
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          void task.run(async () => {
            await action("ad-evidence", {
              prospectId: p.id,
              sourceUrl: f.get("sourceUrl"),
              evidence: f.get("evidence"),
              confirmed: f.has("confirmed"),
            });
            reload();
            form.reset();
            return "Advertising observation saved.";
          });
        }}
      >
        <Field label="Ad transparency or public evidence URL">
          <input type="url" name="sourceUrl" required placeholder="https://" />
        </Field>
        <Field label="Observed advertising evidence">
          <textarea
            rows={2}
            name="evidence"
            required
            placeholder="Describe the ad and where you observed it."
          />
        </Field>
        <label className="wk-check">
          <input type="checkbox" name="confirmed" />I verified active
          advertising from this source.
        </label>
        <div>
          <Submit busy={task.busy}>Save advertising observation</Submit>
        </div>
      </form>
      <h3 className="wk-subtitle">Ad copy and landing page</h3>
      <form className="wk-form" onSubmit={event=>{
        event.preventDefault();
        const adCopy=String(new FormData(event.currentTarget).get("adCopy")||"");
        void comparison.run(async()=>{
          setRelevance(await action<NonNullable<typeof relevance>>("advertising-review",{prospectId:p.id,adCopy}));
          reload();
        });
      }}>
        <Field label="Ad copy" hint="Compare the wording with this prospect’s latest completed website audit."><textarea name="adCopy" required minLength={10} maxLength={3000} rows={3}/></Field>
        <div><Submit busy={comparison.busy}>Compare wording</Submit></div>
        {comparison.feedback}
      </form>
      {relevance && <div className="wk-section-edit"><strong>Term overlap</strong><p>{relevance.summary}</p>
        <p>Matched terms · {relevance.matched.join(", ")||"None"}</p>
        <p>Terms unobserved on the landing page · {relevance.absent.join(", ")||"None"}</p>
        <small>{dateLabel(relevance.observedAt)} · <a href={safeHttp(relevance.pageUrl)} target="_blank" rel="noreferrer">Observed page ↗</a></small>
        <small>This comparison measures wording overlap. Advertising confirmation requires separate evidence.</small>
      </div>}
      {data.proposals
        .filter((q) => q.prospect_id === p.id)
        .map((q) => (
          <Link
            className="wk-text-link"
            key={q.id}
            href={"/dashboard/proposals/" + q.id}
          >
            {q.title} <ArrowUpRight size={13} />
          </Link>
        ))}
    </Panel>
  );
}
export function Prospects({
  opportunities = false,
}: {
  opportunities?: boolean;
}) {
  const { data, reload } = useWorkspace(),
    task = useTask();
  const [search, setSearch] = useState(""),
    [stage, setStage] = useState(""),
    [dueOnly, setDueOnly] = useState(false),
    [now] = useState(() => Date.now()),
    [selected, setSelected] = useState(""),
    [board, setBoard] = useState(false),
    [sort, setSort] = useState(opportunities ? "score" : "newest"),
    [min, setMin] = useState(0),
    [industry, setIndustry] = useState(""),
    [chosen, setChosen] = useState<string[]>([]);
  const [signalFilter, setSignalFilter] = useState({
    technology: "",
    category: "",
    service: "",
    advertising: "",
    performance: "",
  });
  const signals = useResource<Record<string, ProspectSignals>>(
    "/api/prospect-intelligence?ids=" +
      data.prospects.map((p) => p.id).join(",") +
      "&observation=" +
      encodeURIComponent(data.evidence?.[0]?.id || ""),
  );
  const byProspect = signals.data || {};
  const signalKeys = ["technology", "category", "service"] as const;
  const matchesSignals = (id: string) => {
    const record = byProspect[id];
    if (
      !signalKeys.every(
        (key) =>
          !signalFilter[key] || record?.[key].includes(signalFilter[key]),
      )
    )
      return false;
    if (
      signalFilter.advertising &&
      record?.advertising !== signalFilter.advertising
    )
      return false;
    return (
      !signalFilter.performance ||
      (record?.performance != null &&
        record.performance < Number(signalFilter.performance))
    );
  };
  const filtered = data.prospects
    .filter(
      (p) =>
        (!opportunities || p.score != null) &&
        (!stage || p.status === stage) &&
        (!dueOnly ||
          (p.follow_up_at &&
            Date.parse(p.follow_up_at) <= now &&
            !["Won", "Lost"].includes(p.status))) &&
        (!industry || p.industry === industry) &&
        matchesSignals(p.id) &&
        (p.score ?? 0) >= min &&
        [p.name, p.url, p.location, p.industry, ...(p.tags || [])]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "score"
        ? (b.score ?? -1) - (a.score ?? -1)
        : sort === "name"
          ? (a.name || a.url || "").localeCompare(b.name || b.url || "")
          : b.created_at.localeCompare(a.created_at),
    );
  const [initial] = useState(() =>
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("prospect") || "",
  );
  const p = data.prospects.find((x) => x.id === (selected || initial));
  const nextStep = (prospect: Prospect) => {
    const draft = data.proposals.find((q) => q.prospect_id === prospect.id);
    if (draft)
      return (
        <Link className="wk-text-link" href={"/dashboard/proposals/" + draft.id}>
          Open pitch
        </Link>
      );
    if (["Won", "Lost"].includes(prospect.status))
      return (
        <Link className="wk-text-link" href={"/dashboard/prospects/" + prospect.id}>
          View history
        </Link>
      );
    return <QuickPitch prospectId={prospect.id} website={prospect.url} name={prospect.name} />;
  };
  const rows = (arr: Prospect[]) =>
    arr.map((r) => (
      <tr key={r.id}>
        <td>
          <input
            aria-label={"Select " + (r.name || r.url)}
            type="checkbox"
            checked={chosen.includes(r.id)}
            onChange={(e) =>
              setChosen(
                e.target.checked
                  ? [...chosen, r.id]
                  : chosen.filter((id) => id !== r.id),
              )
            }
          />
        </td>
        <td>
          <Link className="wk-record" href={"/dashboard/prospects/"+r.id}>
            {r.name || r.url}
            <small>{r.url}</small>
          </Link>
        </td>
        <td>{r.location || "—"}</td>
        <td>{r.score ?? "—"}</td>
        <td>
          <Badge>{label(r.status)}</Badge>
        </td>
        <td>{dateLabel(r.follow_up_at || undefined)}</td>
        <td>{nextStep(r)}</td>
      </tr>
    ));
  return (
    <>
      <Heading
        title={opportunities ? "Opportunities" : "Pipeline"}
        description={
          opportunities
            ? "Prioritize businesses using evidence from completed audits."
            : "Organize the businesses in your sales pipeline."
        }
      >
        <Link href="/dashboard/discover" className="wk-primary">
          <Plus size={15} />
          Add prospects
        </Link>
      </Heading>
      <Panel>
        <div className="wk-filter">
          <label className="wk-search">
            <Search size={16} />
            <input
              aria-label="Search prospects"
              placeholder="Search prospects…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by stage"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          >
            <option value="">All stages</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
          <label className="wk-check">
            <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
            Follow-ups due
          </label>
          <select
            aria-label="Filter by industry"
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
          >
            <option value="">All industries</option>
            {[
              ...new Set(data.prospects.map((p) => p.industry).filter(Boolean)),
            ].map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
          <select
            aria-label="Sort prospects"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="score">Highest score</option>
            <option value="name">Business name</option>
          </select>
          {opportunities && (
            <select
              aria-label="Minimum score"
              value={min}
              onChange={(e) => setMin(+e.target.value)}
            >
              {[0, 40, 60, 80].map((s) => (
                <option key={s} value={s}>
                  {s ? s + "+ score" : "Any score"}
                </option>
              ))}
            </select>
          )}
          <button
            className="wk-icon"
            aria-label={board ? "Show table" : "Show kanban board"}
            title={board ? "Show table" : "Show kanban board"}
            onClick={() => setBoard(!board)}
          >
            {board ? <List size={17} /> : <PanelsTopLeft size={17} />}
            <span>{board ? "Table view" : "Board view"}</span>
          </button>
          <button
            className="wk-icon"
            aria-label="Export prospects to CSV"
            title="Export prospects to CSV"
            disabled={task.busy}
            onClick={() =>
              task.run(() =>
                downloadFile(
                  "/api/workspace/export",
                  "sitetopitch-prospects.csv",
                ),
              )
            }
          >
            <Download size={17} />
            <span>Export CSV</span>
          </button>
        </div>
        <details className="wk-evidence-filter">
          <summary>Filter by audit evidence</summary>
          {signals.error && (
            <p className="wk-alert error" role="alert">
              {signals.error}
            </p>
          )}
          <div className="wk-two">
            {signalKeys.map((key) => (
              <Field
                key={key}
                label={
                  key === "category"
                    ? "Opportunity type"
                    : key === "service"
                      ? "Suggested service"
                      : "Detected technology"
                }
              >
                <select
                  value={signalFilter[key]}
                  onChange={(e) =>
                    setSignalFilter((s) => ({ ...s, [key]: e.target.value }))
                  }
                >
                  <option value="">All</option>
                  {[
                    ...new Set(
                      Object.values(byProspect).flatMap((p) => p[key]),
                    ),
                  ]
                    .sort()
                    .map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                </select>
              </Field>
            ))}
            <Field label="Advertising evidence">
              <select
                value={signalFilter.advertising}
                onChange={(e) =>
                  setSignalFilter((s) => ({
                    ...s,
                    advertising: e.target.value,
                  }))
                }
              >
                <option value="">Any status</option>
                {[
                  "Confirmed advertising activity",
                  "Advertising technology detected",
                  "Advertising activity unknown",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Mobile performance">
              <select
                value={signalFilter.performance}
                onChange={(e) =>
                  setSignalFilter((s) => ({
                    ...s,
                    performance: e.target.value,
                  }))
                }
              >
                <option value="">Any score</option>
                <option value="50">Measured below 50</option>
                <option value="90">Measured below 90</option>
              </select>
            </Field>
          </div>
        </details>
        {chosen.length > 0 && (
          <form className="wk-inline wk-form" onSubmit={e=>{e.preventDefault();const tag=String(new FormData(e.currentTarget).get("tag"));void task.run(async()=>{await api("/api/research",{ids:chosen,tag});reload();return "Tag added.";});}}>
            <Field label="Tag selected prospects"><input name="tag" required maxLength={80}/></Field><Submit busy={task.busy}>Add tag</Submit>
            <button type="button" className="wk-secondary" disabled={task.busy} onClick={()=>task.run(()=>downloadFile("/api/workspace/export?"+new URLSearchParams(chosen.map(id=>["id",id])),"selected-prospects.csv"))}>Export selected imports</button>
          </form>
        )}
        {chosen.length > 0 && data.workspace.plan === "agency" && (
          <div className="wk-inline">
          {chosen.length <= 50 && <Link className="wk-primary" href={"/dashboard/batches?" + new URLSearchParams(chosen.map(id => ["prospect", id]))}>
            Screen {chosen.length} selected before pitching
          </Link>}
          <button
            className="wk-secondary"
            disabled={task.busy || chosen.length > 60 || data.prospects.some(p => chosen.includes(p.id) && !p.url)}
            onClick={() =>
              task.run(async () => {
                await action("bulk-audit", { ids: chosen });
                setChosen([]);
                reload();
                return "Analysis jobs queued.";
              })
            }
          >
            Run full audits · up to {chosen.length} credit{chosen.length === 1 ? "" : "s"}
          </button>
          </div>
        )}
        {task.feedback}
        {filtered.length ? (
          board ? (
            <div className="wk-board">
              {stages.map((s) => (
                <div key={s}>
                  <h3>{label(s)}</h3>
                  {filtered
                    .filter((r) => r.status === s)
                    .map((r) => (
                      <button key={r.id} onClick={() => setSelected(r.id)}>
                        {r.name || r.url}
                        <small>{r.industry || r.url}</small>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          ) : (
            <Table
              head={[
                "",
                "Business",
                "Location",
                "Score",
                "Status",
                "Follow-up",
                "Next step",
              ]}
            >
              {rows(filtered)}
            </Table>
          )
        ) : (
          <Empty
            title={
              data.prospects.length
                ? "No matching prospects"
                : "Your pipeline is empty"
            }
            href={
              opportunities ? "/dashboard/audits/new" : "/dashboard/discover"
            }
            cta={opportunities ? "Start an audit" : "Add a business"}
          >
            {data.prospects.length
              ? "Adjust your filters or run an audit to find more opportunities."
              : "Add your first business to begin."}
          </Empty>
        )}
      </Panel>
      {p && <ProspectEditor key={p.id} p={p} close={() => setSelected("-")} />}
    </>
  );
}

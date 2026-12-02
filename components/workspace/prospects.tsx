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
  Upload,
} from "lucide-react";
import { useWorkspace } from "./shell";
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
import { action, dateLabel, downloadFile, label, safeHttp } from "./client";
import type { Prospect, ProspectSignals } from "./types";

export const stages = [
  "Discovered",
  "Qualified",
  "Audit completed",
  "Proposal generated",
  "Contacted",
  "Interested",
  "Meeting booked",
  "Won",
  "Lost",
];
import { csvRows, type ImportRow } from "./csv";
export function Discover() {
  const { reload } = useWorkspace(),
    task = useTask();
  const [tab, setTab] = useState("Add business"),
    [found, setFound] = useState<Prospect[] | null>(null),
    [file, setFile] = useState<File | null>(null);
  const tabs = ["Add business", "Paste URLs", "Import CSV", "Search directory"];
  return (
    <>
      <Heading
        title="Discover businesses"
        description="Bring a prospect into your pipeline or search a licensed business directory."
      />
      <Panel>
        <div className="wk-tabs">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        <form
          key={tab}
          className="wk-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            void task.run(async () => {
              if (tab === "Add business") {
                await action("prospect", Object.fromEntries(f));
                reload();
                form.reset();
                return "Business saved to your prospects.";
              }
              if (tab === "Search directory") {
                const results = await action<
                  Prospect[] | { results?: Prospect[]; businesses?: Prospect[] }
                >("discover", {
                  ...Object.fromEntries(f),
                  minRating: Number(f.get("minRating") || 0),
                });
                setFound(
                  Array.isArray(results)
                    ? results
                    : results.results || results.businesses || [],
                );
                return;
              }
              let rows: ImportRow[];
              if (tab === "Paste URLs")
                rows = String(f.get("urls"))
                  .split(/[\s,]+/)
                  .filter(Boolean)
                  .map((url) => ({ url }));
              else {
                if (!file) throw new Error("Choose a CSV file.");
                if (file.size > 1024 * 1024)
                  throw new Error("Choose a CSV smaller than 1 MB.");
                rows = csvRows(await file.text());
              }
              if (!rows.length || rows.length > 100)
                throw new Error(
                  "Import between 1 and 100 prospects at a time.",
                );
              const imported = await action<{
                count?: number;
                imported?: number;
              }>("import", { rows });
              reload();
              form.reset();
              setFile(null);
              return (
                (imported.count ?? imported.imported ?? rows.length) +
                " prospect records processed."
              );
            });
          }}
        >
          {tab === "Add business" && (
            <>
              <Field label="Website">
                <input
                  required
                  name="url"
                  placeholder="example.com"
                  autoCapitalize="none"
                />
              </Field>
              <div className="wk-two">
                <Field label="Business name">
                  <input name="name" placeholder="Company name" />
                </Field>
                <Field label="Industry">
                  <input name="industry" placeholder="Roofing" />
                </Field>
                <Field label="Location">
                  <input name="location" placeholder="Austin, TX" />
                </Field>
                <Field label="Public business contact">
                  <input name="contact" placeholder="Email or phone" />
                </Field>
              </div>
            </>
          )}
          {tab === "Paste URLs" && (
            <Field
              label="Website URLs"
              hint="Enter one website per line. Up to 100 per import."
            >
              <textarea
                name="urls"
                rows={7}
                required
                placeholder={"roofing-company.com\nlandscaping-company.com"}
              />
            </Field>
          )}
          {tab === "Import CSV" && (
            <Field
              label="Prospect CSV"
              hint="Include a url column. Optional columns are name, industry, location and contact."
            >
              <input
                type="file"
                accept=".csv,text/csv"
                required
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </Field>
          )}
          {tab === "Search directory" && (
            <div className="wk-two">
              <Field label="Industry">
                <input
                  required
                  name="industry"
                  placeholder="Roofing contractors"
                />
              </Field>
              <Field label="City">
                <input required name="city" placeholder="Austin" />
              </Field>
              <Field label="Country code">
                <input
                  required
                  name="country"
                  defaultValue="US"
                  pattern="[A-Za-z]{2}"
                  maxLength={2}
                  title="Two-letter country code"
                />
              </Field>
              <Field label="Minimum rating">
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  defaultValue="0"
                  name="minRating"
                />
              </Field>
            </div>
          )}
          {task.feedback}
          <div>
            <Submit busy={task.busy}>
              {tab === "Add business" ? (
                <>
                  <Plus size={15} />
                  Save prospect
                </>
              ) : tab === "Search directory" ? (
                <>
                  <Search size={15} />
                  Search directory
                </>
              ) : (
                <>
                  <Upload size={15} />
                  Import prospects
                </>
              )}
            </Submit>
          </div>
        </form>
      </Panel>
      {tab === "Search directory" && found && (
        <Panel title="Search results">
          {found.length ? (
            <Table head={["Business", "Website", ""]}>
              {found.map((r, i) => (
                <tr key={r.id || i}>
                  <td>{r.name}</td>
                  <td>{r.url}</td>
                  <td>
                    <button
                      className="wk-secondary"
                      disabled={!r.url || task.busy}
                      onClick={() =>
                        task.run(async () => {
                          await action("prospect", {
                            name: r.name,
                            url: r.url,
                            industry: r.industry,
                            location: r.location,
                            source: "dataforseo",
                          });
                          reload();
                          return "Business saved.";
                        })
                      }
                    >
                      Save business
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty title="No businesses matched">
              Try a different industry or city.
            </Empty>
          )}
        </Panel>
      )}
    </>
  );
}
function ProspectEditor({ p, close }: { p: Prospect; close: () => void }) {
  const [relevance,setRelevance]=useState<{matched:string[];absent:string[];observedAt:string;pageUrl:string;summary:string}|null>(null);
  const comparison=useTask();
  const { data, reload } = useWorkspace(),
    task = useTask(),
    router = useRouter();
  return (
    <Panel
      title={p.name || p.url}
      accessory={
        <button className="wk-text-link" onClick={close}>
          Close details
        </button>
      }
    >
      <div className="wk-inline">
        <a href={safeHttp(p.url)} target="_blank" rel="noreferrer">
          {p.url} <ArrowUpRight size={13} />
        </a>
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
            disabled={task.busy}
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
          ? (a.name || a.url).localeCompare(b.name || b.url)
          : b.created_at.localeCompare(a.created_at),
    );
  const [initial] = useState(() =>
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("prospect") || "",
  );
  const p = data.prospects.find((x) => x.id === (selected || initial));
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
          <button className="wk-record" onClick={() => setSelected(r.id)}>
            {r.name || r.url}
            <small>{r.url}</small>
          </button>
        </td>
        <td>{r.location || "—"}</td>
        <td>{r.score ?? "—"}</td>
        <td>
          <Badge>{label(r.status)}</Badge>
        </td>
        <td>{dateLabel(r.analyzed_at)}</td>
      </tr>
    ));
  return (
    <>
      <Heading
        title={opportunities ? "Opportunities" : "Prospects"}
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
            onClick={() => setBoard(!board)}
          >
            {board ? <List size={17} /> : <PanelsTopLeft size={17} />}
          </button>
          <button
            className="wk-icon"
            aria-label="Export prospects to CSV"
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
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                await action("bulk-audit", { ids: chosen });
                setChosen([]);
                reload();
                return "Analysis jobs queued.";
              })
            }
          >
            Analyze {chosen.length} selected
          </button>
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
                "Last analyzed",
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

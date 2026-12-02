"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  CalendarDays,
  ExternalLink,
  List,
  PanelsTopLeft,
  Radio,
  Search,
} from "lucide-react";
import { api, dateLabel } from "@/components/workspace/client";
import {
  Field,
  Heading,
  Loading,
  Panel,
  useResource,
  useTask,
} from "@/components/workspace/ui";
import { parseCsvTable } from "@/components/workspace/csv";
import {
  categories,
  filtersSchema,
  types,
  type Filters,
  type Opportunity,
  type radarScores,
} from "@/lib/radar/model";
import "./radar.css";

type Row = Opportunity & {
  websiteOrigin?: string;
  active: boolean;
  saved: boolean;
  canVerify: boolean;
  prospectId: string | null;
  scores: ReturnType<typeof radarScores>;
};
type Saved = {
  id: string;
  name: string;
  filters: Filters;
  frequency: string;
  email_enabled: boolean;
};
type Catalog = {
  rows: Row[];
  total: number;
  page: number;
  pageSize: number;
  enabled: boolean;
  searches: Saved[];
  counts: Record<string, number>;
  state: {
    last_success: string | null;
    last_error: string | null;
    watermark: string | null;
  };
};
const budget = (o: Opportunity) => {
  const money = (n: number) =>
    new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n) +
    " " +
    (o.currency || "");
  if (o.budget_min !== null || o.budget_max !== null)
    return [
      o.budget_min !== null ? "From " + money(o.budget_min) : null,
      o.budget_max !== null ? "Up to " + money(o.budget_max) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  return o.budget_estimate !== null
    ? money(o.budget_estimate) + " source estimate"
    : "Unknown";
};
function displayDate(s: string | null) {
  return s ? dateLabel(s) : "Unknown";
}
const humanSource = (s: string) =>
  s === "uk-ft" ? "UK Find a Tender" : "Workspace import";
const visibleState = (o: Row) =>
  o.active
    ? "Active request"
    : o.deadline && Date.parse(o.deadline) <= Date.now()
      ? "Expired"
      : o.status === "closed"
        ? "Closed"
        : o.source_status === "unverified"
          ? "Unverified source"
          : "Requires verification";
const post = <T,>(body: unknown) => api<T>("/api/radar", body);

function Evidence({ row, reload }: { row: Row; reload: () => void }) {
  const task = useTask(),
    router = useRouter();
  const [step, setStep] = useState("research");
  const requiresSite = ["audit", "redesign", "proposal", "pitch"].includes(
    step,
  );
  return (
    <div className="radar-evidence">
      <p>{row.evidence}</p>
      <dl className="radar-details">
        {Object.entries({
          Buyer: row.buyer,
          Published: displayDate(row.published_at),
          Deadline: displayDate(row.deadline),
          "Buyer location": [row.location, row.country]
            .filter(Boolean)
            .join(", "),
          Budget: budget(row),
          "Source checked": displayDate(row.verified_at),
          "Evidence confidence": row.scores.confidence,
          "Business website": row.website
            ? row.website + " · " + (row.websiteOrigin || "Original source")
            : null,
          "Public business contact": row.business_contact,
        }).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v || "Unknown"}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>How the intent score is calculated</summary>
        <ul>
          {row.scores.factors.map((f) => (
            <li key={f.label}>
              {f.label} · {f.points} points
            </li>
          ))}
        </ul>
        <p>
          Agency service match: {row.scores.relevance}/100. Scores rank evidence
          rather than predicting contract awards.
        </p>
      </details>
      <div className="wk-inline">
        <a
          className="wk-secondary"
          href={row.source_url}
          target="_blank"
          rel="noreferrer"
        >
          View original source <ExternalLink size={14} />
        </a>
        {row.canVerify && (
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                await post({ action: "verify", id: row.id });
                reload();
                return "Source checked.";
              })
            }
          >
            Verify quoted request
          </button>
        )}
        <button
          className="wk-secondary"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              await post({ action: row.saved ? "unsave" : "save", id: row.id });
              reload();
            })
          }
        >
          <Bookmark size={14} />
          {row.saved ? "Remove bookmark" : "Save opportunity"}
        </button>
        {!row.prospectId && (
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                await post({ action: "prospect", id: row.id });
                reload();
                return "Added to your prospects.";
              })
            }
          >
            Add to prospects
          </button>
        )}
      </div>
      <div className="wk-inline">
        <Field label="Next step">
          <select value={step} onChange={(e) => setStep(e.target.value)}>
            {Object.entries({
              research: "Research business",
              contacts: "Find business contacts",
              audit: "Generate audit (up to 1 credit)",
              redesign: "Generate redesign",
              pitch: "Draft RFP response",
              proposal: "Generate proposal",
            }).map(([k, v]) => (
              <option
                key={k}
                value={k}
                disabled={
                  !row.website &&
                  ["audit", "redesign", "pitch", "proposal"].includes(k)
                }
              >
                {v}
              </option>
            ))}
          </select>
        </Field>
        <button
          className="wk-primary"
          disabled={task.busy || (requiresSite && !row.website)}
          onClick={() =>
            task.run(async () => {
              const out = await post<{ url: string }>({
                action: "workflow",
                id: row.id,
                step,
              });
              router.push(out.url);
            })
          }
        >
          Continue
        </button>
      </div>
      {!row.website && (
        <p className="wk-note">
          Open the prospect and add its business website to enable audit and
          design tools.
        </p>
      )}
      {task.feedback}
    </div>
  );
}
function FilterForm({
  filters,
  apply,
}: {
  filters: Filters;
  apply: (f: Filters) => void;
}) {
  const task = useTask();
  return (
    <details className="radar-fold">
      <summary>
        <Search size={15} /> Filter opportunities
      </summary>
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void task.run(async () => {
            const values: Record<string, unknown> = { only: filters.only };
            for (const [k, v] of f) {
              if (typeof v === "string" && v.trim())
                values[k] = ["minScore", "budgetMin", "budgetMax"].includes(k)
                  ? Number(v)
                  : v.trim();
            }
            const parsed = filtersSchema.safeParse(values);
            if (!parsed.success)
              throw new Error(parsed.error.issues[0].message);
            apply(parsed.data);
          });
        }}
      >
        <div className="radar-grid">
          {(
            [
              ["country", "Country code", "GB"],
              ["location", "City or region", ""],
              ["industry", "Industry", ""],
              ["currency", "Budget currency", "GBP"],
            ] as const
          ).map(([k, v, p]) => (
            <Field key={k} label={v}>
              <input
                name={k}
                placeholder={p}
                defaultValue={filters[k] || ""}
                maxLength={k === "currency" ? 3 : 100}
              />
            </Field>
          ))}
          {(
            [
              ["service", "Requested service", categories],
              ["classification", "Evidence type", types],
              ["source", "Source", ["uk-ft", "manual"]],
              ["website", "Business website available", ["yes", "no"]],
            ] as const
          ).map(([k, label, opts]) => (
            <Field key={k} label={label}>
              <select name={k} defaultValue={filters[k] || ""}>
                <option value="">Any</option>
                {opts.map((o) => (
                  <option value={o} key={o}>
                    {k === "source" ? humanSource(o) : o}
                  </option>
                ))}
              </select>
            </Field>
          ))}
          {(
            [
              ["since", "Published since", "date"],
              ["due", "Deadline before or on", "date"],
              ["budgetMin", "Minimum budget", "number"],
              ["budgetMax", "Maximum budget", "number"],
              ["minScore", "Minimum intent score", "number"],
            ] as const
          ).map(([k, v, type]) => (
            <Field key={k} label={v}>
              <input
                name={k}
                type={type}
                min={type === "number" ? 0 : undefined}
                max={k === "minScore" ? 100 : undefined}
                defaultValue={filters[k] ?? ""}
              />
            </Field>
          ))}
        </div>
        {task.feedback}
        <div className="wk-inline">
          <button className="wk-primary">Apply filters</button>
          <button
            type="button"
            className="wk-secondary"
            onClick={() => apply({ only: "active" })}
          >
            Clear filters
          </button>
        </div>
      </form>
    </details>
  );
}
function SavedSearches({
  searches,
  filters,
  reload,
  apply,
}: {
  searches: Saved[];
  filters: Filters;
  reload: () => void;
  apply: (f: Filters) => void;
}) {
  const task = useTask();
  const [editing, setEditing] = useState<Saved | null>(null);
  return (
    <details className="radar-fold">
      <summary>
        <CalendarDays size={15} /> Saved searches & alerts ({searches.length})
      </summary>
      {searches.map((s) => (
        <div key={s.id} className="radar-saved">
          <strong>{s.name}</strong>
          <span>
            {s.frequency} · {s.email_enabled ? "in-app and email" : "in-app"}
          </span>
          <button className="wk-text-link" onClick={() => apply(s.filters)}>
            Load filters
          </button>
          <button className="wk-text-link" onClick={() => setEditing(s)}>
            Edit alerts
          </button>
          <button
            className="wk-text-link"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                await post({ action: "delete-search", id: s.id });
                if (editing?.id === s.id) setEditing(null);
                reload();
              })
            }
          >
            Remove
          </button>
        </div>
      ))}
      <form
        key={editing?.id || "create"}
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          void task.run(async () => {
            await post({
              action: "search",
              id: editing?.id,
              name: f.get("name"),
              filters: editing?.filters || filters,
              frequency: f.get("frequency"),
              email: f.has("email"),
            });
            reload();
            setEditing(null);
            form.reset();
            return "Saved search preferences.";
          });
        }}
      >
        <div className="radar-grid">
          <Field label="Search name">
            <input
              name="name"
              maxLength={80}
              required
              defaultValue={editing?.name}
            />
          </Field>
          <Field label="Alert frequency">
            <select
              name="frequency"
              defaultValue={editing?.frequency || "daily"}
            >
              <option value="off">Off</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </Field>
        </div>
        <label className="wk-check">
          <input
            type="checkbox"
            name="email"
            defaultChecked={editing?.email_enabled}
          />
          Email matches and upcoming deadlines to my confirmed workspace email
        </label>
        <div className="wk-inline">
          <button className="wk-secondary" disabled={task.busy}>
            {editing ? "Update saved search" : "Save current filters"}
          </button>
          {editing && (
            <button
              className="wk-text-link"
              type="button"
              onClick={() => setEditing(null)}
            >
              New search
            </button>
          )}
        </div>
      </form>
      {task.feedback}
    </details>
  );
}
export function importRadarCsv(raw: string) {
  const [header, ...rows] = parseCsvTable(raw);
  const keys = (header || []).map((s) =>
    s
      .trim()
      .replace(/^\uFEFF/, "")
      .toLowerCase(),
  );
  if (!["source_url", "title", "evidence"].every((k) => keys.includes(k)))
    throw new Error("CSV needs source_url, title and evidence columns.");
  if (rows.length > 100)
    throw new Error("Import up to 100 opportunities per file.");
  const fields: Record<string, string> = {
    source_url: "sourceUrl",
    title: "title",
    evidence: "evidence",
    buyer: "buyer",
    website: "website",
    country: "country",
    location: "location",
    industry: "industry",
    published: "published",
    deadline: "deadline",
  };
  return rows.map((row) =>
    Object.fromEntries(
      keys.flatMap((k, i) =>
        fields[k] && row[i] ? [[fields[k], row[i]]] : [],
      ),
    ),
  );
}
function Import({ reload }: { reload: () => void }) {
  const task = useTask();
  return (
    <details className="radar-fold">
      <summary>Import an opportunity</summary>
      <p className="wk-note">
        Workspace submissions are private and carry an unverified source label.
      </p>
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          void task.run(async () => {
            const row = Object.fromEntries([...f].filter(([, v]) => v));
            await post({ action: "manual", rows: [row] });
            reload();
            form.reset();
            return "Imported. Select All evidence to view it.";
          });
        }}
      >
        <div className="radar-grid">
          {(
            [
              ["title", "Opportunity title", "text", true],
              ["sourceUrl", "Original source URL", "url", true],
              ["buyer", "Business name", "text", false],
              ["website", "Business website", "url", false],
              ["country", "Country code", "text", false],
            ] as const
          ).map(([k, l, t, r]) => (
            <Field label={l} key={k}>
              <input name={k} type={t} required={r} />
            </Field>
          ))}
        </div>
        <Field label="Quoted evidence or permitted summary">
          <textarea minLength={10} maxLength={1500} name="evidence" required />
        </Field>
        <div>
          <button className="wk-secondary" disabled={task.busy}>
            Save private opportunity
          </button>
        </div>
      </form>
      <Field
        label="Import CSV"
        hint="Required columns: source_url, title, evidence. Optional: buyer, website, country, location, industry, published, deadline."
      >
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={task.busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              void task.run(async () => {
                if (file.size > 200000)
                  throw new Error("Use a CSV smaller than 200 KB.");
                const rows = importRadarCsv(await file.text());
                await post({ action: "manual", rows });
                reload();
                return "Imported. Select All evidence to review your records.";
              });
          }}
        />
      </Field>
      {task.feedback}
    </details>
  );
}
function exportRows(rows: Row[]) {
  const cell = (x: unknown) => {
    const s = String(x ?? "");
    return (
      '"' + (/^[=+@\-\t\r]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
    );
  };
  const grid = [
    [
      "Title",
      "Buyer",
      "Service",
      "Original source",
      "Observed",
      "Evidence",
      "Budget",
      "Status",
    ],
    ...rows.map((o) => [
      o.title,
      o.buyer,
      o.service,
      o.source_url,
      o.verified_at,
      o.evidence,
      budget(o),
      visibleState(o),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob([grid.map((r) => r.map(cell).join(",")).join("\r\n")], {
      type: "text/csv",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "sitetopitch-radar.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function BuyerRadar() {
  const [filters, setFilters] = useState<Filters>({ only: "active" }),
    [page, setPage] = useState(1),
    [mode, setMode] = useState<"cards" | "table">("cards"),
    [expanded, setExpanded] = useState("");
  const view = useResource<Catalog>(
    "/api/radar?page=" +
      page +
      "&filters=" +
      encodeURIComponent(JSON.stringify(filters)),
  );
  const apply = (next: Filters) => {
    setPage(1);
    setExpanded("");
    setFilters(next);
  };
  const data = view.data;
  return (
    <div className="radar-page">
      <Heading
        title="Active Buyer Radar"
        description="Find published requests for agency services. Check the evidence, deadline and buyer before building a pitch."
      />
      <FilterForm
        key={JSON.stringify(filters)}
        filters={filters}
        apply={apply}
      />
      {!data ? (
        <Loading error={view.error} retry={view.reload} />
      ) : (
        <>
          <section className="radar-stats" aria-label="Opportunity counts">
            {(
              [
                ["new", "New this week"],
                ["active", "Active requests"],
                ["relevant", "High relevance"],
                ["today", "Discovered today"],
                ["saved", "Saved"],
                ["budget", "Active with budget"],
              ] as const
            ).map(([k, l]) => (
              <div key={k}>
                <strong>{data.counts[k]}</strong>
                <span>{l}</span>
              </div>
            ))}
          </section>
          <div className="wk-inline radar-source">
            <Radio size={16} />
            <strong>UK Find a Tender</strong>
            <span>
              {!data.enabled
                ? "Provider disabled"
                : data.state.last_error ||
                  (!data.state.last_success
                    ? "Waiting for the first source sync"
                    : "Last successful sync " +
                      displayDate(data.state.last_success))}
            </span>
          </div>
          <SavedSearches
            searches={data.searches}
            filters={filters}
            reload={view.reload}
            apply={apply}
          />
          <Import reload={view.reload} />
          <Panel title="Opportunity feed">
            <div className="wk-inline radar-controls">
              <Field label="Show">
                <select
                  value={filters.only}
                  onChange={(e) =>
                    apply({
                      ...filters,
                      only: e.target.value as Filters["only"],
                    })
                  }
                >
                  {Object.entries({
                    active: "Active buying requests",
                    relevant: "High relevance",
                    today: "Discovered today",
                    budget: "Known published budgets",
                    saved: "Saved opportunities",
                    all: "All evidence",
                  }).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <button
                className="wk-secondary"
                aria-pressed={mode === "cards"}
                onClick={() => setMode("cards")}
              >
                <PanelsTopLeft size={14} />
                Cards
              </button>
              <button
                className="wk-secondary"
                aria-pressed={mode === "table"}
                onClick={() => setMode("table")}
              >
                <List size={14} />
                Table
              </button>
              <button
                className="wk-secondary"
                disabled={!data.rows.length}
                onClick={() => exportRows(data.rows)}
              >
                Export page
              </button>
            </div>
            {!data.rows.length ? (
              <div className="wk-empty">
                <Search size={25} />
                <h3>No matching opportunities</h3>
                <p>
                  Broaden the filters, import a source, or save this search for
                  future matches.
                </p>
              </div>
            ) : mode === "cards" ? (
              <div className="radar-cards">
                {data.rows.map((o) => (
                  <article key={o.id} className="radar-card">
                    <div className="radar-kicker">
                      {humanSource(o.source)} · {visibleState(o)}
                    </div>
                    <h3>{o.title}</h3>
                    <p>
                      {o.buyer || "Buyer unknown"} ·{" "}
                      {o.service || "Service unknown"}
                    </p>
                    <p>{o.evidence}</p>
                    <div className="radar-meta">
                      <span>Intent {o.scores.intent}/100</span>
                      <span>{budget(o)}</span>
                      <span>{displayDate(o.published_at)}</span>
                    </div>
                    <button
                      className="wk-text-link"
                      aria-expanded={expanded === o.id}
                      onClick={() => setExpanded(expanded === o.id ? "" : o.id)}
                    >
                      Evidence & actions
                    </button>
                    {expanded === o.id && (
                      <Evidence row={o} reload={view.reload} />
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="radar-scroll">
                <table className="radar-table">
                  <thead>
                    <tr>
                      {[
                        "Opportunity / buyer",
                        "Service",
                        "Source / published",
                        "Budget",
                        "Intent",
                        "Status",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <button
                            className="wk-text-link"
                            onClick={() => setExpanded(o.id)}
                          >
                            {o.title}
                          </button>
                          <small>{o.buyer || "Buyer unknown"}</small>
                        </td>
                        <td>{o.service || "Unknown"}</td>
                        <td>
                          {humanSource(o.source)}
                          <small>{displayDate(o.published_at)}</small>
                        </td>
                        <td>{budget(o)}</td>
                        <td>{o.scores.intent}</td>
                        <td>{visibleState(o)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.rows.find((o) => o.id === expanded) && (
                  <Evidence
                    row={data.rows.find((o) => o.id === expanded)!}
                    reload={view.reload}
                  />
                )}
              </div>
            )}
            <div className="wk-inline radar-pager">
              <button
                className="wk-secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span>
                {data.total} matches · Page {page}
              </span>
              <button
                className="wk-secondary"
                disabled={page * data.pageSize >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </Panel>
          <small>
            Contains public sector information licensed under the{" "}
            <a
              href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
              target="_blank"
              rel="noreferrer"
            >
              Open Government Licence v3.0
            </a>
            .
          </small>
        </>
      )}
    </div>
  );
}

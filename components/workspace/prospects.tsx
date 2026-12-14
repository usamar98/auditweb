"use client";
import { useEffect, useState } from "react";
import { Download, List, PanelsTopLeft, Search } from "lucide-react";
import { useWorkspace } from "./shell";
import { LeadLink as Link, useLeadRouter } from "./lead-navigation";
import { LeadNextStep, type PipelineLead } from "./lead-next-step";
import {
  Panel,
  Field,
  Submit,
  useTask,
  useResource,
  Badge,
  Table,
  Empty,
  Loading,
} from "./ui";
import { action, api, dateLabel, downloadFile, label } from "./client";
import { supportedStages as stages } from "@/lib/research/intelligence";
import type { ProspectSignals } from "./types";

const filters = {
  all: "All leads",
  high: "High potential",
  ready: "Ready to pitch",
  unverified: "Verify website",
  due: "Follow-ups due",
  won: "Won",
  scored: "Scored",
};
type Filter = keyof typeof filters;

export function Prospects({
  initialFilter,
  onDiscover,
}: {
  initialFilter: string;
  onDiscover: () => void;
}) {
  const { data, reload } = useWorkspace(),
    task = useTask(),
    router = useLeadRouter();
  const [filter, setFilter] = useState<Filter>(
      Object.hasOwn(filters, initialFilter) ? (initialFilter as Filter) : "all",
    ),
    [search, setSearch] = useState(""),
    [q, setQuery] = useState(""),
    [stage, setStage] = useState(""),
    [board, setBoard] = useState(false),
    [sort, setSort] = useState(
      filter === "high" || filter === "scored" ? "score" : "priority",
    ),
    [min, setMin] = useState(0),
    [industry, setIndustry] = useState(""),
    [chosen, setChosen] = useState<string[]>([]),
    [page, setPage] = useState(1),
    [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const query = new URLSearchParams({
    q,
    filter,
    stage,
    sort,
    industry,
    min: String(min),
    page: String(page),
  });
  const list = useResource<{ items: PipelineLead[]; total: number }>(
    "/api/workspace/leads?" + query,
    60000,
    data,
  );
  const items = list.data?.items || [];
  function resetPage() {
    setChosen([]);
    setPage(1);
  }
  const signalDefaults = {
    technology: "",
    category: "",
    service: "",
    advertising: "",
    performance: "",
  };
  const [signalFilter, setSignalFilter] = useState(signalDefaults);
  const [showEvidence, setShowEvidence] = useState(false);
  const hasSignals = Object.values(signalFilter).some(Boolean);
  const signals = useResource<Record<string, ProspectSignals>>(
    items.length && (showEvidence || hasSignals)
      ? "/api/prospect-intelligence?ids=" + items.map((p) => p.id).join(",")
      : "",
    0,
    data.evidence?.[0]?.id,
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

  const filtered = items.filter((p) => matchesSignals(p.id));
  const selection = filtered.filter((p) => chosen.includes(p.id));
  const ids = selection.map((p) => p.id);
  const hasSites = selection.every((p) => p.url);
  function choose(key: Filter) {
    resetPage();
    setFilter(key);
    setStage("");
    setIndustry("");
    setMin(0);
    setSearch("");
    setQuery("");
    setSignalFilter(signalDefaults);
    setSort(key === "high" || key === "scored" ? "score" : "priority");
  }
  return (
    <Panel>
      <div className="ld-filter-group" role="group" aria-label="Quick filters">
        {Object.entries(filters)
          .filter(([key]) => key !== "scored" || filter === "scored")
          .map(([key, title]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => choose(key as Filter)}
            >
              {title}
            </button>
          ))}
      </div>
      <div className="wk-filter">
        <label className="wk-search">
          <Search size={16} />
          <input
            aria-label="Search leads"
            placeholder="Business, city or tag…"
            maxLength={120}
            value={search}
            onChange={(e) => {
              resetPage();
              setSearch(e.target.value);
            }}
          />
        </label>
        <select
          aria-label="Filter by stage"
          value={stage}
          onChange={(e) => {
            resetPage();
            setStage(e.target.value);
          }}
        >
          <option value="">All stages</option>
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort leads"
          value={sort}
          onChange={(e) => {
            resetPage();
            setSort(e.target.value);
          }}
        >
          <option value="priority">Due first, then score</option>
          <option value="score">Highest score</option>
          <option value="newest">Newest first</option>
          <option value="name">Business name</option>
        </select>
        <button
          className="wk-icon"
          aria-label={board ? "Show table" : "Show kanban board"}
          title={board ? "Show table" : "Show kanban board"}
          onClick={() => {
            setChosen([]);
            setBoard(!board);
          }}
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

      <details
        className="wk-evidence-filter"
        onToggle={(e) => setShowEvidence(e.currentTarget.open)}
      >
        <summary>
          More filters{min || industry || hasSignals ? " · Active" : ""}
        </summary>
        <div className="wk-two">
          <Field label="Industry">
            <select
              value={industry}
              onChange={(e) => {
                resetPage();
                setIndustry(e.target.value);
              }}
            >
              <option value="">All industries</option>
              {[
                ...new Set(
                  [
                    industry,
                    ...data.prospects.map((p) => p.industry),
                    ...items.map((p) => p.industry),
                  ].filter(Boolean),
                ),
              ].map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </Field>
          <Field label="Minimum score">
            <select
              value={min}
              onChange={(e) => {
                resetPage();
                setMin(+e.target.value);
              }}
            >
              {[0, 40, 60, 80].map((s) => (
                <option key={s} value={s}>
                  {s ? s + "+ score" : "Any score"}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="wk-note">Filter this page by audit evidence</p>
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
                {[...new Set(Object.values(byProspect).flatMap((p) => p[key]))]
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

      {selection.length > 0 && (
        <div className="ld-bulk">
          <div className="wk-inline">
            <strong>{ids.length} selected</strong>
            {data.workspace.plan === "agency" &&
              ids.length <= 50 &&
              hasSites && (
                <Link
                  className="wk-primary"
                  href={
                    "/dashboard/batches?" +
                    new URLSearchParams(
                      selection.flatMap((p) => [
                        ["prospect", p.id],
                        ["name", p.name],
                      ]),
                    )
                  }
                >
                  Review bulk pitches
                </Link>
              )}
            {data.workspace.plan === "agency" && (
              <button
                type="button"
                className="wk-secondary"
                disabled={task.busy || ids.length > 60 || !hasSites}
                onClick={() =>
                  task.run(async () => {
                    await action("bulk-audit", { ids });
                    setChosen([]);
                    reload();
                    return "Analysis jobs queued.";
                  })
                }
              >
                Run full audits · up to {ids.length} credit
                {ids.length === 1 ? "" : "s"}
              </button>
            )}
            <button className="wk-text-link" onClick={() => setChosen([])}>
              Clear selection
            </button>
          </div>
          {!hasSites && (
            <p className="wk-note">
              Verify the selected websites before running a bulk audit or pitch.
            </p>
          )}
          <form
            className="wk-inline wk-form"
            onSubmit={(e) => {
              e.preventDefault();
              const tag = String(new FormData(e.currentTarget).get("tag"));
              void task.run(async () => {
                await api("/api/research", { ids, tag });
                reload();
                return "Tag added.";
              });
            }}
          >
            {data.workspace.plan !== "free" && (
              <>
                <Field label="Tag selected leads">
                  <input name="tag" required maxLength={80} />
                </Field>
                <Submit busy={task.busy}>Add tag</Submit>
              </>
            )}
            <button
              type="button"
              className="wk-secondary"
              disabled={task.busy}
              onClick={() =>
                task.run(() =>
                  downloadFile(
                    "/api/workspace/export?" +
                      new URLSearchParams(ids.map((id) => ["id", id])),
                    "selected-prospects.csv",
                  ),
                )
              }
            >
              Export selected imports
            </button>
          </form>
        </div>
      )}
      {task.feedback}
      {!list.data ? (
        <Loading error={list.error} retry={list.reload} />
      ) : filtered.length ? (
        <>
          <div className="ld-row-count">
            <strong>
              {hasSignals ? filtered.length + " shown · " : ""}
              {list.data.total} {list.data.total === 1 ? "lead" : "leads"}
            </strong>
            <span>
              {filter === "high"
                ? "Audit scores of 60 or more"
                : filter === "ready"
                  ? "Website saved and no pitch in progress"
                  : "Scores come from completed audits"}
            </span>
          </div>
          {board ? (
            <div className="wk-board">
              {stages.map((s) => (
                <div key={s}>
                  <h3>{s}</h3>
                  {filtered
                    .filter((p) => p.status === s)
                    .map((p) => (
                      <button
                        key={p.id}
                        onClick={() =>
                          router.push("/dashboard/prospects/" + p.id)
                        }
                      >
                        {p.name}
                        <small>
                          {p.industry || p.url || "Website unverified"}
                        </small>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="ld-table">
              <Table
                head={[
                  "",
                  "Business",
                  "Score",
                  "Stage",
                  "Follow-up",
                  "Next step",
                ]}
              >
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"Select " + p.name}
                        checked={chosen.includes(p.id)}
                        onChange={(e) =>
                          setChosen(
                            e.target.checked
                              ? [...chosen, p.id]
                              : chosen.filter((id) => id !== p.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <Link
                        className="wk-record"
                        href={"/dashboard/prospects/" + p.id}
                      >
                        {p.name || p.url}
                        <small>
                          {[p.location, p.url || "Website unverified"]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </Link>
                      {!!p.contacts && (
                        <Link
                          className="wk-text-link"
                          href={"/dashboard/prospects/" + p.id + "#contacts"}
                        >
                          {p.contacts} contact{p.contacts === 1 ? "" : "s"}
                        </Link>
                      )}
                    </td>
                    <td>
                      {p.score == null && p.listing_priority ? (
                        <small
                          className="ld-rating"
                          title="Initial priority from discovery"
                        >
                          {label(p.listing_priority)} priority
                        </small>
                      ) : (
                        <span
                          className="ld-score"
                          data-high={(p.score ?? 0) >= 60}
                        >
                          {p.score ?? "—"}
                        </span>
                      )}
                    </td>
                    <td>
                      <Badge>{label(p.status)}</Badge>
                      {p.engagement && (
                        <small className="ld-engagement">
                          Pitch · {label(p.engagement)}
                        </small>
                      )}
                    </td>
                    <td>
                      {!["Won", "Lost"].includes(p.status) && p.follow_up_at ? (
                        <span
                          className="ld-date"
                          data-due={Date.parse(p.follow_up_at) <= now}
                        >
                          {dateLabel(p.follow_up_at)}
                        </span>
                      ) : (
                        <span className="ld-no-date">—</span>
                      )}
                    </td>
                    <td>
                      <LeadNextStep lead={p} now={now} />
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          )}
        </>
      ) : (
        <Empty
          title={
            data.prospects.length
              ? "No matching leads"
              : "Your pipeline is empty"
          }
        >
          {data.prospects.length ? (
            <button className="wk-text-link" onClick={() => choose("all")}>
              Clear filters
            </button>
          ) : (
            <button className="wk-text-link" onClick={onDiscover}>
              Find a business
            </button>
          )}
        </Empty>
      )}
      {(page > 1 || (list.data?.total ?? 0) > 100) && (
        <div className="wk-inline dc-pager">
          <button
            className="wk-secondary"
            disabled={page === 1}
            onClick={() => {
              setPage(page - 1);
              setChosen([]);
            }}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            className="wk-secondary"
            disabled={page * 100 >= (list.data?.total ?? 0)}
            onClick={() => {
              setPage(page + 1);
              setChosen([]);
            }}
          >
            Next
          </button>
        </div>
      )}
    </Panel>
  );
}

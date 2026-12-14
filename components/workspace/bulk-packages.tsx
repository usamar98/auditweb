"use client";
import { LeadLink as Link } from "./lead-navigation";
import { useRef, useState } from "react";
import { api, dateLabel, downloadFile } from "./client";
import { Field, Heading, Loading, Panel, useResource, useTask } from "./ui";
import { useWorkspace } from "./shell";
import type { ScreenEvidence } from "@/lib/server/pitch-screen";

type Item = {
  id: string;
  status: string;
  enrichment: string;
  error?: string;
  audit_id: string | null;
  reusable_audit_id?: string | null;
  proposal_id?: string;
  redesign_id?: string;
  prospect_id: string;
  prospects: { name: string; score: number | null };
  website_audits: { status: string; updated_at: string } | null;
  screen_status: "queued" | "running" | "done" | "failed" | "cancelled";
  screen_score: number | null;
  screen_evidence: ScreenEvidence | null;
  screened_at: string | null;
};
type Batches = {
  cap: number;
  screenAllowance: number;
  contactAllowance: number;
  remainingScreens: number;
  selected?: string;
  batches: { id: string; created_at: string; cancelled: boolean }[];
  items: Item[];
};
type Candidate = {
  id: string;
  name: string;
  score: number | null;
  industry: string | null;
  location: string | null;
};
const sourceHref = (value?: string) =>
  value && /^https?:\/\//i.test(value) ? value : undefined;
export function BulkPackages({
  initialSelection = [],
}: { initialSelection?: { id: string; name: string }[] } = {}) {
  const { data: workspace, reload } = useWorkspace();
  const [active, setActive] = useState(""),
    [history, setHistory] = useState(1),
    [size, setSize] = useState(
      [10, 25, 50].find((n) => n >= initialSelection.length) ?? 50,
    ),
    [selected, setSelected] = useState<string[]>(() =>
      initialSelection.map((p) => p.id),
    ),
    [review, setReview] = useState<string[]>([]),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("name"),
    [prospectPage, setProspectPage] = useState(1);
  const pending = useRef({ key: "", id: "" });
  const [names, setNames] = useState(
    () => new Map(initialSelection.map((p) => [p.id, p.name])),
  );
  function remember(prospects: { id: string; name: string }[]) {
    setNames((previous) => {
      const next = new Map(previous);
      for (const p of prospects) next.set(p.id, p.name);
      return next;
    });
  }
  const preparePanel = useRef<HTMLDivElement>(null);
  const view = useResource<Batches>(
      "/api/workspace/batches?page=" +
        history +
        (active ? "&id=" + active : ""),
      12000,
    ),
    candidates = useResource<{ candidates: Candidate[]; hasNext: boolean }>(
      `/api/workspace/batches?view=candidates&page=${prospectPage}&field=${filter}&q=${encodeURIComponent(query)}`,
    ),
    task = useTask();
  if (!view.data) return <Loading error={view.error} retry={view.reload} />;
  const { batches, items, cap } = view.data,
    current = view.data.selected;
  const list = candidates.data?.candidates ?? [];
  const ready = items.filter(
    (i) => i.status === "review" && i.screen_status === "done",
  );
  const picked = ready.filter((i) => review.includes(i.id));
  const estimate = picked.filter(
    (i) => !i.audit_id && !i.reusable_audit_id,
  ).length;
  const credits = Math.max(
    0,
    workspace.credits.allowance + workspace.credits.extra,
  );
  const cancelled = batches.find((b) => b.id === current)?.cancelled ?? false;
  const canCheck = (i: Item) =>
    !cancelled &&
    i.status !== "cancelled" &&
    i.screen_status === "done" &&
    ["idle", "failed"].includes(i.enrichment);
  const contactIds = items
    .filter((i) => review.includes(i.id) && canCheck(i))
    .map((i) => i.id);
  function change(action: string, ids: string[] = [], maxCredits = 0) {
    void task.run(async () => {
      let id = current;
      if (action === "start") {
        const key = [...ids].sort().join(",");
        if (key !== pending.current.key)
          pending.current = { key, id: crypto.randomUUID() };
        id = pending.current.id;
      }
      const result = await api<{ changed?: boolean }>(
        "/api/workspace/batches",
        { id, action, ids, maxCredits },
      );
      if (action === "start") {
        setActive(id!);
        setHistory(1);
        setSelected([]);
        pending.current = { key: "", id: "" };
      }
      setReview([]);
      view.reload();
      reload();
      if (result.changed === false)
        return "This batch already reflects that selection.";
      return action === "start"
        ? "Batch saved. Review preliminary findings when the checks finish."
        : action === "generate"
          ? "Selected packages queued. Drafts stay private until you share them."
          : "Batch updated.";
    });
  }
  return (
    <>
      <Heading
        title="Bulk pitch generator"
        description="Review evidence first, then generate a redesign, outreach draft and proposal for the prospects you select."
      />
      {cap === 0 ? (
        <Panel title="Agency access">
          <p>
            Bulk packages are available with an eligible paid plan. You can
            generate a single proposal from an audit.
          </p>
          <Link className="wk-secondary" href="/dashboard/billing">
            View access
          </Link>
        </Panel>
      ) : (
        <>
          <div ref={preparePanel}>
            <Panel title="Choose prospects for a preliminary check">
              <div className="wk-two">
                <Field label="Batch size">
                  <select
                    value={Math.min(size, cap)}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSize(next);
                      setSelected(selected.slice(0, next));
                    }}
                  >
                    {Array.from(
                      new Set(
                        [10, 25, 50, cap].filter((n) => n > 0 && n <= cap),
                      ),
                    )
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option key={n} value={n}>
                          Up to {n} prospects
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Search by">
                  <select
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setProspectPage(1);
                    }}
                  >
                    <option value="name">Business name</option>
                    <option value="industry">Industry</option>
                    <option value="location">City or location</option>
                  </select>
                </Field>
                <Field label="Filter prospects">
                  <input
                    value={query}
                    maxLength={100}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setProspectPage(1);
                    }}
                  />
                </Field>
              </div>
              <button
                type="button"
                className="wk-secondary"
                onClick={() => {
                  remember(list);
                  setSelected(
                    [...new Set([...selected, ...list.map((p) => p.id)])].slice(
                      0,
                      Math.min(size, cap),
                    ),
                  );
                }}
              >
                Select top matches on this page
              </button>
              {selected.length > 0 && (
                <button
                  type="button"
                  className="wk-secondary"
                  onClick={() => setSelected([])}
                >
                  Clear selection
                </button>
              )}
              {selected
                .filter((id) => !list.some((row) => row.id === id))
                .map((id) => (
                  <label className="wk-check" key={id}>
                    <input
                      type="checkbox"
                      checked
                      onChange={() =>
                        setSelected(selected.filter((chosen) => chosen !== id))
                      }
                    />
                    {names.get(id) || "Selected prospect"}
                  </label>
                ))}
              <div className="growth-picks">
                {list.map((p) => (
                  <label className="wk-check" key={p.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      disabled={
                        !selected.includes(p.id) &&
                        selected.length >= Math.min(size, cap)
                      }
                      onChange={(e) => {
                        remember([p]);
                        setSelected(
                          e.target.checked
                            ? [...selected, p.id]
                            : selected.filter((id) => id !== p.id),
                        );
                      }}
                    />
                    {p.name} · {p.score == null ? "Unscored" : p.score + "/100"}
                  </label>
                ))}
              </div>
              {(prospectPage > 1 || candidates.data?.hasNext) && (
                <div className="wk-inline">
                  <button
                    className="wk-secondary"
                    disabled={prospectPage === 1}
                    onClick={() => setProspectPage((n) => n - 1)}
                  >
                    Previous prospects
                  </button>
                  <span>Page {prospectPage}</span>
                  <button
                    className="wk-secondary"
                    disabled={!candidates.data?.hasNext}
                    onClick={() => setProspectPage((n) => n + 1)}
                  >
                    More prospects
                  </button>
                </div>
              )}
              {!candidates.data && (
                <Loading error={candidates.error} retry={candidates.reload} />
              )}
              {candidates.data && !list.length && (
                <p>
                  Save businesses with websites in{" "}
                  <Link href="/dashboard/leads">Discover</Link> to prepare a
                  batch.
                </p>
              )}
              <p>
                {selected.length} selected · <strong>0 audit credits</strong>.
                Each new check reads one public homepage. Existing completed
                audits are reused. Your workspace has{" "}
                {view.data.remainingScreens} of {view.data.screenAllowance}{" "}
                preliminary checks left this month.
              </p>
              <button
                className="wk-primary"
                disabled={!selected.length || task.busy}
                onClick={() => change("start", selected)}
              >
                Run preliminary checks
              </button>
            </Panel>
          </div>
          <Panel title="Batch history">
            <div className="wk-inline">
              <select
                aria-label="Select batch"
                value={current || ""}
                onChange={(e) => {
                  setActive(e.target.value);
                  setReview([]);
                }}
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {dateLabel(b.created_at)} · {b.id.slice(0, 8)}{" "}
                    {b.cancelled ? "· cancelled" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="wk-secondary"
                disabled={history === 1}
                onClick={() => {
                  setActive("");
                  setHistory(history - 1);
                  setReview([]);
                }}
              >
                Newer
              </button>
              <button
                type="button"
                className="wk-secondary"
                disabled={batches.length < 15}
                onClick={() => {
                  setActive("");
                  setHistory(history + 1);
                  setReview([]);
                }}
              >
                Older
              </button>
            </div>
            {items.length > 0 && (
              <>
                {cancelled && (
                  <button
                    className="wk-secondary"
                    type="button"
                    onClick={() => {
                      const picked = items.slice(0, cap);
                      remember(
                        picked.map((i) => ({
                          id: i.prospect_id,
                          name: i.prospects.name,
                        })),
                      );
                      setSelected(picked.map((i) => i.prospect_id));
                      setSize(
                        [10, 25, 50].find((n) => n >= picked.length) ?? cap,
                      );
                      preparePanel.current?.scrollIntoView({ block: "start" });
                    }}
                  >
                    Review these prospects in a new batch
                  </button>
                )}
                <p>
                  {items.filter((i) => i.screen_status === "done").length} of{" "}
                  {items.length} checked ·{" "}
                  {items.filter((i) => i.status === "done").length} packages
                  ready. Homepage scores rank observed HTML issues. Higher
                  scores indicate more issues to review.
                </p>
                {[...items]
                  .sort(
                    (a, b) =>
                      (b.screen_score ?? -1) - (a.screen_score ?? -1) ||
                      a.prospects.name.localeCompare(b.prospects.name),
                  )
                  .map((i) => (
                    <article
                      aria-label={i.prospects.name + " review"}
                      key={i.id}
                    >
                      <div className="growth-batch-row">
                        <label className="wk-check">
                          <input
                            type="checkbox"
                            disabled={
                              cancelled || (!ready.includes(i) && !canCheck(i))
                            }
                            checked={review.includes(i.id)}
                            onChange={(e) =>
                              setReview(
                                e.target.checked
                                  ? [...review, i.id]
                                  : review.filter((id) => id !== i.id),
                              )
                            }
                          />
                          {i.prospects.name}
                        </label>
                        <span>
                          {i.screen_score != null
                            ? "Homepage opportunity " + i.screen_score + "/100"
                            : i.screen_evidence?.source === "completed_audit"
                              ? "Existing full audit"
                              : i.screen_status === "done"
                                ? "Homepage score unknown"
                                : "Preliminary check " + i.screen_status}
                          {" · "}
                          {i.status === "review"
                            ? i.screen_status === "done"
                              ? "Ready for review"
                              : "Awaiting preliminary check"
                            : i.status === "queued" &&
                                i.website_audits?.status !== "completed"
                              ? "Full audit " +
                                (i.website_audits?.status || "queued")
                              : "Package " + i.status}
                          {i.enrichment !== "idle" &&
                            " · Contact check " + i.enrichment}
                        </span>
                        {(i.audit_id || i.reusable_audit_id) && (
                          <Link
                            href={
                              "/dashboard/audits/" +
                              (i.audit_id || i.reusable_audit_id)
                            }
                          >
                            Open full audit
                          </Link>
                        )}
                        {i.proposal_id && (
                          <Link href={"/dashboard/proposals/" + i.proposal_id}>
                            Open proposal
                          </Link>
                        )}
                        {i.redesign_id && (
                          <Link href={"/dashboard/redesigns/" + i.redesign_id}>
                            Open redesign
                          </Link>
                        )}
                        {(i.screen_status === "failed" ||
                          i.status === "failed" ||
                          i.website_audits?.status === "failed") &&
                          !cancelled &&
                          i.status !== "cancelled" && (
                            <button
                              className="wk-secondary"
                              disabled={
                                task.busy ||
                                (i.website_audits?.status === "failed" &&
                                  credits < 1)
                              }
                              onClick={() =>
                                change(
                                  "retry",
                                  [i.id],
                                  i.website_audits?.status === "failed" ? 1 : 0,
                                )
                              }
                            >
                              Retry{" "}
                              {i.screen_status === "failed"
                                ? "preliminary check (0 credits)"
                                : i.website_audits?.status === "failed"
                                  ? "full audit (up to 1 credit)"
                                  : "draft generation (0 credits)"}
                            </button>
                          )}
                      </div>
                      {i.screen_evidence?.summary && (
                        <div>
                          <p>{i.screen_evidence.summary}</p>
                          {i.screen_evidence.findings?.length > 0 && (
                            <ul>
                              {i.screen_evidence.findings.map(
                                (finding, index) => (
                                  <li key={index}>{finding}</li>
                                ),
                              )}
                            </ul>
                          )}
                          <small>
                            {sourceHref(i.screen_evidence.url) && (
                              <a
                                href={sourceHref(i.screen_evidence.url)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Source page
                              </a>
                            )}{" "}
                            {(i.screen_evidence.observedAt ||
                              i.screened_at) && (
                              <>
                                ·{" "}
                                {dateLabel(
                                  i.screen_evidence.observedAt ||
                                    i.screened_at!,
                                )}
                              </>
                            )}
                          </small>
                        </div>
                      )}
                      {i.error && <p role="status">{i.error}</p>}
                    </article>
                  ))}
                <p>
                  {picked.length} packages selected ·{" "}
                  <strong>
                    Up to {estimate} audit{" "}
                    {estimate === 1 ? "credit" : "credits"}
                  </strong>{" "}
                  · {credits} available. Each selected website that needs a full
                  audit uses one credit. Reused audits and drafts use zero
                  additional credits.
                </p>
                {estimate > credits && (
                  <p role="status">
                    Reduce the selection to fit your available audit credits.
                  </p>
                )}
                {contactIds.length > 0 && (
                  <p>
                    Contact enrichment can use up to {contactIds.length} of your
                    workspace’s {view.data.contactAllowance} daily public
                    contact checks. Results checked in the last 24 hours are
                    reused.
                  </p>
                )}
                <div className="wk-inline">
                  <button
                    className="wk-primary"
                    disabled={
                      task.busy ||
                      cancelled ||
                      !picked.length ||
                      estimate > credits
                    }
                    onClick={() =>
                      change(
                        "generate",
                        picked.map((i) => i.id),
                        estimate,
                      )
                    }
                  >
                    Generate selected packages
                  </button>
                  <button
                    className="wk-secondary"
                    disabled={task.busy || !contactIds.length}
                    onClick={() => change("enrich", contactIds)}
                  >
                    Check public contacts for selected ({contactIds.length})
                  </button>
                  {!cancelled &&
                    items.some(
                      (i) => !["done", "cancelled"].includes(i.status),
                    ) && (
                      <button
                        className="wk-secondary"
                        disabled={task.busy}
                        onClick={() => change("cancel")}
                      >
                        Cancel remaining work
                      </button>
                    )}
                </div>
                <small>
                  Audits already queued continue and remain in your workspace.
                  Each proposal stays private until you publish it.
                </small>
                {items.some((i) => i.status === "done") && (
                  <div>
                    <button
                      className="wk-secondary"
                      disabled={task.busy}
                      onClick={() =>
                        void task.run(() =>
                          downloadFile(
                            "/api/workspace/batches/export?id=" + current,
                            "sitetopitch-packages.json",
                          ),
                        )
                      }
                    >
                      Export eligible completed packages
                    </button>
                    <p>
                      Exports include user-imported businesses. Each completed
                      proposal can also be shared from its editor.
                    </p>
                  </div>
                )}
              </>
            )}
            {!items.length && <p>Your saved batches will appear here.</p>}
          </Panel>
        </>
      )}
      {task.feedback}
      {view.error && <p role="alert">{view.error}</p>}
    </>
  );
}

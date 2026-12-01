"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Radar,
  MapPin,
  LocateFixed,
  House,
  Droplets,
  Fan,
  Sprout,
  Sparkles,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  X,
  FileSearch,
  Target,
  PanelTop,
  FileText,
  Crosshair,
  ArrowUpRight,
} from "lucide-react";
import { examples, type Sample } from "@/lib/marketing";

const icons = {
  roof: House,
  pipes: Droplets,
  air: Fan,
  leaf: Sprout,
  clean: Sparkles,
};
export function BusinessIcon({ item }: { item: Sample }) {
  const Icon = icons[item.icon as keyof typeof icons];
  return (
    <span aria-hidden="true" className={"business-icon " + item.color}>
      <Icon size={19} strokeWidth={1.8} />
    </span>
  );
}

export function RadarPanel({ onReport }: { onReport: (s: Sample) => void }) {
  const [selected, select] = useState(0);
  const item = examples[selected];
  return (
    <div
      className="radar-frame"
      aria-label="Interactive sample opportunity radar"
    >
      <div className="radar-header">
        <span>
          <Radar size={19} />
          Opportunity radar
        </span>
        <span className="radar-sample">
          <i /> Sample data
        </span>
      </div>
      <div className="radar-map">
        <div className="radar-location">
          <MapPin size={12} /> Austin, TX
        </div>
        <div className="map-coordinate">30.2672° N &nbsp; 97.7431° W</div>
        <div className="radar-field" aria-hidden="true">
          <div className="radar-sweep" />
          <div className="radar-axis horizontal" />
          <div className="radar-axis vertical" />
          {[1, 2, 3, 4].map((i) => (
            <i key={i} style={{ width: i * 24 + "%", height: i * 24 + "%" }} />
          ))}
        </div>
        {examples.map((p, i) => (
          <button
            key={p.name}
            aria-label={"Select " + p.name}
            aria-pressed={i === selected}
            className={"map-pin pin-" + i + (i === selected ? " selected" : "")}
            style={{ left: p.x + "%", top: p.y + "%" }}
            onClick={() => select(i)}
          >
            <span />
          </button>
        ))}
        <button
          className="radar-card"
          onClick={() => onReport(item)}
          aria-label={"View sample report for " + item.name}
        >
          <span className="map-card-ico">
            <BusinessIcon item={item} />
          </span>
          <span className="radar-card-copy">
            <strong>{item.name}</strong>
            <small>{item.type}</small>
          </span>
          <span className="map-score">
            {item.score}
            <small>/100</small>
          </span>
        </button>
        <button
          className="recenter"
          onClick={() => select((selected + 1) % examples.length)}
          aria-label="Locate next sample prospect"
        >
          <LocateFixed size={17} />
        </button>
      </div>
      <div className="radar-bottom">
        <span>
          <i /> {examples.length} opportunities detected
        </span>
        <span>
          <Crosshair size={12} /> Discovery preview
        </span>
      </div>
    </div>
  );
}

export function SampleReport({
  item,
  onClose,
  initialTab = "Audit",
}: {
  item: Sample;
  onClose: () => void;
  initialTab?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => {
      d?.close();
    };
  }, []);
  return (
    <dialog
      className="report-dialog"
      ref={dialog}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      aria-label="Sample opportunity report"
    >
      <div className="report-inner">
        <div className="report-top">
          <span className="eyebrow">
            <FileSearch size={15} />
            Sample opportunity report
          </span>
          <button
            className="round-icon"
            aria-label="Close sample report"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        <div className="report-name">
          <BusinessIcon item={item} />
          <div>
            <h2>{item.name}</h2>
            <p>
              {item.industry} · {item.city}
            </p>
          </div>
        </div>
        <div className="report-tabs">
          {["Audit", "Redesign", "Proposal"].map((t) => (
            <button aria-pressed={tab === t} onClick={() => setTab(t)} key={t}>
              {t}
            </button>
          ))}
        </div>
        {tab === "Audit" ? (
          <>
            <div className="score-summary">
              <span>Sample opportunity score</span>
              <strong>
                {item.score}
                <small>/100</small>
              </strong>
            </div>
            <h3>{item.issue}</h3>
            <p>{item.evidence}</p>
            <h4>Recommended service</h4>
            <p>{item.service}</p>
          </>
        ) : tab === "Redesign" ? (
          <>
            <h3>Before and after</h3>
            <div className="before-concept">
              <small>Existing sample page</small>
              <strong>{item.name}</strong>
              <p>{item.issue}</p>
            </div>
            <div className="concept-preview">
              <small>PROPOSED CONCEPT · {item.name.toUpperCase()}</small>
              <strong>
                Local {item.industry.toLowerCase()} services in Austin.
              </strong>
              <span>Request an estimate</span>
            </div>
            <p>
              This illustrative concept brings the service and inquiry action
              into the first screen.
            </p>
          </>
        ) : (
          <>
            <span className="pill-sample">Sample proposal</span>
            <h3>
              {item.type} for {item.name}
            </h3>
            <p>{item.evidence}</p>
            <h4>Suggested project scope</h4>
            <p>
              {item.service} Review the revised page on mobile and measure
              inquiry completion after launch.
            </p>
          </>
        )}
        <div className="report-foot">
          <span>Illustrative business and findings.</span>
          <Link className="pa-btn pa-btn-primary" href="/register">
            Create your own report
          </Link>
        </div>
      </div>
    </dialog>
  );
}
export function Explorer({ onReport }: { onReport: (s: Sample) => void }) {
  const [filter, setFilter] = useState("All industries");
  const [options, setOptions] = useState(false);
  const [high, setHigh] = useState(false);
  const [list, setList] = useState("score");
  let rows = examples.filter(
    (s) =>
      (filter === "All industries" || s.industry === filter) &&
      (!high || s.score >= 80),
  );
  if (list === "name")
    rows = [...rows].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="explorer-section" id="opportunities">
      <div className="frame">
        <div className="section-label">
          <span />
          Interactive preview
        </div>
        <div className="section-heading">
          <div>
            <h2>
              Opportunity explorer<span className="accent">.</span>
            </h2>
            <p>
              Look inside a sample market and see what makes a prospect worth
              pitching.
            </p>
          </div>
          <span className="market-tag">
            <MapPin size={14} /> Austin, Texas
          </span>
        </div>
        <div className="explorer-box">
          <div className="table-toolbar">
            <div className="table-title">
              <Target size={18} />
              <strong>Discovered opportunities</strong>{" "}
              <span className="count-pill">{rows.length}</span>
            </div>
            <div className="table-controls">
              <label className="select-frame">
                <span className="sr-only">Industry</span>
                <select
                  aria-label="Industry"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  {["All industries", ...examples.map((s) => s.industry)].map(
                    (o) => (
                      <option key={o}>{o}</option>
                    ),
                  )}
                </select>
                <ChevronDown size={12} />
              </label>
              <button
                className={"filter-toggle" + (options ? " active" : "")}
                aria-expanded={options}
                onClick={() => setOptions(!options)}
              >
                <SlidersHorizontal size={14} />
                <span>Filters</span>
              </button>
            </div>
          </div>
          {options && (
            <div className="filter-panel">
              <label>
                <input
                  type="checkbox"
                  checked={high}
                  onChange={(e) => setHigh(e.target.checked)}
                />{" "}
                High priority only (80+)
              </label>
              <label>
                Sort by{" "}
                <select value={list} onChange={(e) => setList(e.target.value)}>
                  <option value="score">Highest score</option>
                  <option value="name">Business name</option>
                </select>
              </label>
            </div>
          )}
          <div className="table-scroll">
            <table className="prospect-table">
              <thead>
                <tr>
                  {["Business", "Industry", "Opportunity", "Score", ""].map(
                    (t, i) => (
                      <th key={i} scope="col">
                        {t}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.name}>
                    <td>
                      <button onClick={() => onReport(s)} className="biz-cell">
                        <BusinessIcon item={s} />
                        <span>
                          {s.name}
                          <small>{s.city}</small>
                        </span>
                      </button>
                    </td>
                    <td>{s.industry}</td>
                    <td>
                      <span className="opp-tag">{s.type}</span>
                    </td>
                    <td>
                      <span className="table-score">
                        <b>{s.score}</b>
                        <i>
                          <em style={{ width: s.score + "%" }} />
                        </i>
                      </span>
                    </td>
                    <td>
                      <button
                        onClick={() => onReport(s)}
                        className="row-open"
                        aria-label={"Open " + s.name + " sample report"}
                      >
                        <ChevronRight size={17} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="empty-demo">
                No sample prospects match these filters.
              </div>
            )}
          </div>
          <div className="table-caption">
            Illustrative sample data{" "}
            <span>Click a business to inspect its report</span>
          </div>
        </div>
      </div>
    </section>
  );
}
export function ExampleGallery({ initialView }: { initialView?: string }) {
  const tab =
    initialView === "redesign"
      ? "Redesign"
      : initialView === "proposal"
        ? "Proposal"
        : "Audit";
  const [item, setItem] = useState<Sample | null>(
    initialView ? examples[0] : null,
  );
  return (
    <>
      <div className="examples-grid">
        {examples.map((e) => (
          <button
            onClick={() => setItem(e)}
            key={e.name}
            className="resource-card example-card"
          >
            <BusinessIcon item={e} />
            <small>
              {e.industry} · {e.city}
            </small>
            <h3>{e.name}</h3>
            <p>{e.issue}</p>
            <span className="text-action">
              Read sample report <ArrowUpRight size={15} />
            </span>
          </button>
        ))}
      </div>
      {item && (
        <SampleReport
          item={item}
          initialTab={tab}
          onClose={() => setItem(null)}
        />
      )}
    </>
  );
}
export const flowSteps = [
  {
    icon: Radar,
    name: "Discover",
    copy: "Find businesses in your target market.",
  },
  {
    icon: Target,
    name: "Qualify",
    copy: "Rank prospects with website evidence.",
  },
  {
    icon: PanelTop,
    name: "Pitch",
    copy: "Build a concept and a tailored proposal.",
  },
  {
    icon: FileText,
    name: "Close",
    copy: "Share your work and track engagement.",
  },
];

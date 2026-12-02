"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe2,
  LayoutGrid,
  Map,
  MapPin,
  ScanLine,
  SlidersHorizontal,
  Smartphone,
} from "lucide-react";
import { AustinOpportunityMap } from "@/components/austin-opportunity-map";
import { focusGoogleOpportunity } from "@/components/google-austin-map";
import { ConceptPreview } from "@/components/concept-preview";
import { BusinessIcon } from "@/components/opportunity-demo";
import {
  AUSTIN_MAP_HEIGHT,
  AUSTIN_MAP_PARKS_SOURCE_URL,
  AUSTIN_MAP_SOURCE_URL,
  AUSTIN_MAP_SRC,
  AUSTIN_MAP_WIDTH,
  projectAustinPoint,
} from "@/lib/austin-map";
import { examples, type Sample } from "@/lib/marketing";
import "./market-section.css";

type ReportAction = { onReport: (item: Sample) => void };
const industries = [...new Set(examples.map((item) => item.industry))];
const featured = examples[0];
const steps = [
  { id: "pitch-prospect", title: "Find a prospect" },
  { id: "pitch-evidence", title: "Check the evidence" },
  { id: "pitch-redesign", title: "Compare the redesign" },
  { id: "pitch-proposal", title: "Build the proposal" },
] as const;

export function HomeMarket({ onReport }: ReportAction) {
  const [view, setView] = useState<"cards" | "map">("map");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [industry, setIndustry] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highPriority, setHighPriority] = useState(false);
  const [sort, setSort] = useState("score");
  const [position, setPosition] = useState(0);
  const rail = useRef<HTMLUListElement>(null);
  const mapRegion = useRef<HTMLDivElement>(null);
  const records = examples
    .filter(
      (item) =>
        (!industry || item.industry === industry) &&
        (!highPriority || item.score >= 85),
    )
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : b.score - a.score,
    );

  function changeView(next: "cards" | "map") {
    if (view === next) return;
    setView(next);
    setPosition(0);
  }

  function showOnMap(index: number) {
    setSelectedIndex(index);
    const region = mapRegion.current;
    if (!region) return;
    const marker = region.querySelector<HTMLButtonElement>(
      `[data-austin-marker="${index}"]`,
    );
    if (marker) marker.focus({ preventScroll: true });
    else focusGoogleOpportunity(region, index);
    region.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  function goTo(index: number) {
    const node = rail.current;
    const card = node?.children[index];
    if (!node || !card) return;
    node.scrollTo({
      left:
        card.getBoundingClientRect().left -
        node.getBoundingClientRect().left +
        node.scrollLeft,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  function updatePosition() {
    const node = rail.current;
    if (!node || records.length < 2) return;
    const stride =
      node.children[1].getBoundingClientRect().left -
      node.children[0].getBoundingClientRect().left;
    if (stride > 0)
      setPosition(
        Math.min(
          records.length - 1,
          Math.max(0, Math.round(node.scrollLeft / stride)),
        ),
      );
  }

  return (
    <section
      className="hm-directory"
      id="opportunities"
      aria-labelledby="hm-market-title"
    >
      <div className="launch-frame">
        <div className="hm-market-heading">
          <div>
            <h2 id="hm-market-title">Explore opportunities.</h2>
            <p>
              Explore sample business locations in Austin. Open a report to see
              the website issue and the service you could pitch.
            </p>
          </div>
          <div
            className="hm-view-switch"
            role="group"
            aria-label="Opportunity view"
          >
            <button
              type="button"
              aria-pressed={view === "map"}
              onClick={() => changeView("map")}
            >
              <Map size={16} />
              Map
            </button>
            <button
              type="button"
              aria-pressed={view === "cards"}
              onClick={() => changeView("cards")}
            >
              <LayoutGrid size={15} />
              Cards
            </button>
          </div>
        </div>
        {view === "cards" ? (
          <>
            <div className="hm-filter-bar">
              <div className="hm-select">
                <select
                  aria-label="Industry"
                  value={industry}
                  onChange={(event) => {
                    setIndustry(event.target.value);
                    setPosition(0);
                  }}
                >
                  <option value="">All industries</option>
                  {industries.map((trade) => (
                    <option key={trade}>{trade}</option>
                  ))}
                </select>
                <ChevronDown size={13} />
              </div>
              <button
                type="button"
                className="hm-filter-toggle"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={14} />
                Filters
                {highPriority && <i aria-label="High priority filter active" />}
              </button>
              <span aria-live="polite">
                {records.length} sample{" "}
                {records.length === 1 ? "opportunity" : "opportunities"}
              </span>
            </div>
            {filtersOpen && (
              <div className="hm-filter-options">
                <label>
                  <input
                    type="checkbox"
                    checked={highPriority}
                    onChange={(event) => {
                      setHighPriority(event.target.checked);
                      setPosition(0);
                    }}
                  />
                  High priority only (85+)
                </label>
                <label>
                  Sort by{" "}
                  <select
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPosition(0);
                    }}
                  >
                    <option value="score">Highest score</option>
                    <option value="name">Business name</option>
                  </select>
                </label>
              </div>
            )}
            <ul
              key={`${industry}-${highPriority}-${sort}`}
              ref={rail}
              className="hm-cards"
              onScroll={updatePosition}
              aria-label="Sample opportunities"
            >
              {records.map((item) => (
                <li key={item.name}>
                  <article className="hm-opportunity">
                    <div className="hm-card-top">
                      <span className="hm-trade">
                        <BusinessIcon item={item} />
                        {item.industry}
                      </span>
                      <span
                        className="hm-score"
                        title="Sample opportunity score"
                        aria-label={
                          "Opportunity score " + item.score + " out of 100"
                        }
                      >
                        <i />
                        {item.score}
                        <small>/100</small>
                      </span>
                    </div>
                    <h3>{item.name}</h3>
                    <p className="hm-locality">
                      <MapPin size={13} />
                      {item.city}
                    </p>
                    <div className="hm-signal">
                      <span>{item.type}</span>
                      <strong>{item.issue}</strong>
                    </div>
                    <button
                      className="hm-report-link"
                      type="button"
                      onClick={() => onReport(item)}
                      aria-label={"View sample report for " + item.name}
                    >
                      View sample report
                      <ArrowUpRight size={15} />
                    </button>
                  </article>
                </li>
              ))}
              {records.length === examples.length && (
                <li className="hm-direct-audit">
                  <Globe2
                    className="hm-direct-globe"
                    aria-hidden="true"
                    size={117}
                    strokeWidth={0.7}
                  />
                  <h3>Have a website in mind?</h3>
                  <p>
                    Run a free audit on a public page and see what you could
                    improve.
                  </p>
                  <Link href="/tools/website-audit">
                    Audit a website <ArrowUpRight size={15} />
                  </Link>
                </li>
              )}
            </ul>
            {records.length === 0 && (
              <div className="hm-empty">
                No sample opportunities match these filters.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setIndustry("");
                    setHighPriority(false);
                    setPosition(0);
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            {records.length > 1 && (
              <div className="hm-rail-nav" aria-label="Browse sample cards">
                <span aria-live="polite">
                  {position + 1} of {records.length}
                </span>
                <button
                  type="button"
                  aria-label="Previous opportunity"
                  disabled={position === 0}
                  onClick={() => goTo(position - 1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  type="button"
                  aria-label="Next opportunity"
                  disabled={position === records.length - 1}
                  onClick={() => goTo(position + 1)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="hm-map-layout">
            <div ref={mapRegion} className="hm-map-region">
              <AustinOpportunityMap
                selectedIndex={selectedIndex}
                onSelect={setSelectedIndex}
                onReport={onReport}
              />
            </div>
            <div className="hm-map-list">
              <h3>Reports on this map</h3>
              <ul aria-label="Mapped sample businesses">
                {examples.map((item, index) => (
                  <li key={item.name} data-selected={index === selectedIndex}>
                    <button
                      type="button"
                      className="hm-map-locate"
                      aria-label={"Show " + item.name + " on map"}
                      aria-pressed={index === selectedIndex}
                      onClick={() => showOnMap(index)}
                    >
                      <BusinessIcon item={item} />
                      <span>
                        <strong>{item.name}</strong>
                        <small>{item.issue}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="hm-map-open"
                      aria-label={"Open " + item.name + " sample report"}
                      onClick={() => {
                        setSelectedIndex(index);
                        onReport(item);
                      }}
                    >
                      Report <ArrowUpRight size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function AustinSampleMap({
  featuredOnly = false,
}: {
  featuredOnly?: boolean;
}) {
  const focus = projectAustinPoint(featured.latitude, featured.longitude);
  const width = featuredOnly ? 560 : 1120;
  const height = featuredOnly ? 320 : 670;
  const left = Math.min(
    AUSTIN_MAP_WIDTH - width,
    Math.max(0, focus.x - width * 0.6),
  );
  const top = Math.min(
    AUSTIN_MAP_HEIGHT - height,
    Math.max(0, focus.y - height * (featuredOnly ? 0.55 : 0.36)),
  );
  const records = featuredOnly ? [featured] : examples;
  return (
    <>
      <svg
        className="hm-static-map"
        aria-hidden="true"
        focusable="false"
        viewBox={`${left} ${top} ${width} ${height}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <image
          href={AUSTIN_MAP_SRC}
          width={AUSTIN_MAP_WIDTH}
          height={AUSTIN_MAP_HEIGHT}
        />
        {records.map((item) => {
          const point = projectAustinPoint(item.latitude, item.longitude);
          const size = featuredOnly ? 40 : item === featured ? 59 : 42;
          return (
            <MapPin
              key={item.name}
              className={
                item === featured
                  ? "hm-static-pin hm-static-feature"
                  : "hm-static-pin"
              }
              x={point.x - size / 2}
              y={point.y - size}
              size={size}
              strokeWidth={1.45}
            />
          );
        })}
      </svg>
      <small className="hm-static-credit">
        {featuredOnly ? "Sample location" : "Sample locations"} ·{" "}
        <a href={AUSTIN_MAP_SOURCE_URL} title="TIGER/Line 2025 streets">
          U.S. Census Bureau
        </a>{" "}
        ·{" "}
        <a href={AUSTIN_MAP_PARKS_SOURCE_URL} title="PAD-US 4.1 parks">
          USGS
        </a>
      </small>
    </>
  );
}

function DiscoveryScene() {
  return (
    <div className="hm-discovery-scene">
      <AustinSampleMap />
      <div className="hm-scene-location">
        <MapPin size={14} />
        {featured.city}
      </div>
      <div className="hm-found-card">
        <div className="hm-found-header">
          <BusinessIcon item={featured} />
          <span>Prospect match</span>
          <strong>
            {featured.score}
            <small>/100</small>
          </strong>
        </div>
        <h3>{featured.name}</h3>
        <p>
          {featured.industry} <span>·</span> {featured.city}
        </p>
        <div className="hm-found-issue">
          <ScanLine size={15} />
          {featured.issue}
        </div>
      </div>
    </div>
  );
}

function AuditScene() {
  return (
    <div className="hm-paper-scene">
      <div className="hm-evidence-sheet">
        <header>
          <span>
            <Smartphone size={16} /> Mobile audit
          </span>
          <span>{featured.name}</span>
        </header>
        <h3>{featured.issue}</h3>
        <p>{featured.evidence}</p>
        <div className="hm-evidence-action">
          <Check size={17} />
          <div>
            <strong>Recommended service</strong>
            <p>{featured.service}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProposalScene({ onReport }: ReportAction) {
  return (
    <div className="hm-paper-scene">
      <div className="hm-proposal-sheet">
        <header>
          <span>
            <FileText size={16} /> Sample proposal
          </span>
          <span>Austin, TX</span>
        </header>
        <h3>Website redesign for {featured.name}</h3>
        <div className="hm-scope">
          <strong>Project scope</strong>
          <p>
            {featured.service} Check the updated inquiry path on a phone before
            launch.
          </p>
        </div>
        <button
          type="button"
          className="hm-full-report"
          onClick={() => onReport(featured)}
        >
          Open report <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function PitchWalkthrough({ onReport }: ReportAction) {
  const [step, setStep] = useState(0);
  const layoutRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef<HTMLDivElement>(null);
  const scenes = {
    "pitch-prospect": <DiscoveryScene />,
    "pitch-evidence": <AuditScene />,
    "pitch-redesign": <ConceptPreview />,
    "pitch-proposal": <ProposalScene onReport={onReport} />,
  };

  useEffect(() => {
    const layout = layoutRef.current;
    const index = indexRef.current;
    if (!layout || !index) return;
    const panels = Array.from(
      layout.querySelectorAll<HTMLElement>(".hm-walk-panel"),
    );
    const narrow = window.matchMedia("(max-width: 770px)");
    let observer: IntersectionObserver;

    const measure = () => {
      const height = document.documentElement.clientHeight;
      const indexHeight = Math.ceil(index.getBoundingClientRect().height);
      // A tall index must leave room to read and operate the scrolling cards.
      const stickyTop = parseFloat(getComputedStyle(index).top) || 0;
      const pin =
        indexHeight + (narrow.matches ? 180 : stickyTop + 12) < height;
      layout.dataset.pin = String(pin);
      layout.style.setProperty("--hm-index-height", indexHeight + "px");
      const inset = narrow.matches && pin ? indexHeight : 0;
      const readingLine = Math.floor(
        inset + Math.min((height - inset) * 0.44, 300),
      );
      function syncStep() {
        let current = 0;
        for (let i = 1; i < panels.length; i++) {
          if (panels[i].getBoundingClientRect().top > readingLine) break;
          current = i;
        }
        setStep(current);
      }
      observer?.disconnect();
      observer = new IntersectionObserver(syncStep, {
        rootMargin: `0px 0px -${height - readingLine}px 0px`,
      });
      panels.forEach((panel) => observer.observe(panel));
      syncStep();
    };

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(index);
    window.addEventListener("resize", measure);
    return () => {
      resize.disconnect();
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <section
      className="hm-walkthrough"
      id="workflow"
      aria-labelledby="hm-walk-title"
    >
      <div className="launch-frame hm-walk-layout" ref={layoutRef}>
        <div className="hm-walk-copy" ref={indexRef}>
          <h2 id="hm-walk-title">How a pitch comes together.</h2>
          <p>
            Follow Lone Star Roofing from the first website finding to a
            proposal.
          </p>
          <div className="hm-steps" role="group" aria-label="Walkthrough steps">
            {steps.map(({ id, title }, i) => (
              <a
                key={id}
                href={"#" + id}
                aria-current={step === i ? "step" : undefined}
              >
                <span aria-hidden="true">{i + 1}</span>
                {title}
                <ChevronRight size={16} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
        <div className="hm-walk-cards">
          {steps.map(({ id, title }, i) => (
            <article
              key={id}
              id={id}
              className="hm-walk-panel hm-demo"
              tabIndex={-1}
              aria-labelledby={id + "-title"}
            >
              <header className="hm-demo-header">
                <span aria-hidden="true">0{i + 1}</span>
                <h3 id={id + "-title"}>{title}</h3>
                <small>Sample</small>
              </header>
              <div className={"hm-screen hm-screen-" + i}>{scenes[id]}</div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

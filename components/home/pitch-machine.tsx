"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  House,
  Leaf,
  Search,
  Snowflake,
  Sparkles,
  Wrench,
} from "lucide-react";
import { examples, type Sample } from "@/lib/marketing";
import "./pitch-machine.css";

type Side = "signals" | "pitches";
interface Props {
  side: Side;
  paused: boolean;
  onReport: (item: Sample) => void;
}

const treatments = {
  roof: {
    icon: House,
    pitch: "A visible estimate request",
    label: "Estimate action",
    photo: "/roofline-concept.webp",
  },
  pipes: {
    icon: Wrench,
    pitch: "A shorter service form",
    label: "Inquiry form",
    photo: "",
  },
  air: {
    icon: Snowflake,
    pitch: "A service-specific snippet",
    label: "Search preview",
    photo: "",
  },
  leaf: {
    icon: Leaf,
    pitch: "A path from gallery to inquiry",
    label: "Project gallery",
    photo: "/design/garden.webp",
  },
  clean: {
    icon: Sparkles,
    pitch: "Booking in the first screen",
    label: "Booking flow",
    photo: "",
  },
} as const;

function treatment(item: Sample) {
  return treatments[item.icon as keyof typeof treatments] ?? treatments.clean;
}

function MiniBrowser({ children }: { children: React.ReactNode }) {
  return (
    <span className="pm-mini-browser">
      <span className="pm-mini-chrome">
        <i />
        <i />
        <i />
      </span>
      {children}
    </span>
  );
}

/** The miniatures are illustrations. Each enclosing card opens its matching sample report. */
function Artwork({ item, side }: { item: Sample; side: Side }) {
  const proposed = side === "pitches";
  const { photo } = treatment(item);
  if (photo) {
    const garden = item.icon === "leaf";
    return (
      <span
        className={
          "pm-art pm-photo-art pm-" + item.color + (proposed ? " pm-after" : "")
        }
        aria-hidden="true"
      >
        <MiniBrowser>
          <span className="pm-mini-photo">
            <Image
              src={photo}
              alt=""
              fill
              sizes="(max-width: 650px) 48vw, 155px"
              draggable={false}
            />
            {proposed ? (
              <span className="pm-photo-brand">
                {garden ? "Oakline" : "Lone Star"}
                <i>
                  {garden ? "Plan a garden" : "Get an estimate"}{" "}
                  <ArrowUpRight />
                </i>
              </span>
            ) : (
              <span className="pm-photo-proof">
                {garden ? "Project gallery" : "Service page"}
              </span>
            )}
          </span>
        </MiniBrowser>
        {!proposed && (
          <span className="pm-proof-pin">
            <Search />
          </span>
        )}
      </span>
    );
  }
  if (item.icon === "pipes") {
    return (
      <span
        className={"pm-art pm-form-art" + (proposed ? " pm-after" : "")}
        aria-hidden="true"
      >
        <MiniBrowser>
          <span className="pm-form-body">
            <b>Service request</b>
            <span className="pm-fields">
              {Array.from({ length: proposed ? 2 : 8 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
            {proposed && (
              <em>
                Request service <ArrowRight />
              </em>
            )}
          </span>
        </MiniBrowser>
        <span className="pm-proof-pin">
          {proposed ? <Check /> : <ClipboardList />}
        </span>
      </span>
    );
  }
  if (item.icon === "air") {
    return (
      <span
        className={"pm-art pm-search-art" + (proposed ? " pm-after" : "")}
        aria-hidden="true"
      >
        <span className="pm-search-paper">
          <span className="pm-search-box">
            <Search />
            <i />
          </span>
          <span className="pm-search-result">
            <b>Hill Country HVAC</b>
            <i />
            <i className={proposed ? "" : "missing"} />
          </span>
        </span>
        <span className="pm-proof-pin">
          {proposed ? <Check /> : <Search />}
        </span>
      </span>
    );
  }
  return (
    <span
      className={"pm-art pm-book-art" + (proposed ? " pm-after" : "")}
      aria-hidden="true"
    >
      <MiniBrowser>
        <span className="pm-calendar">
          <b>
            <CalendarDays />
            Book a visit
          </b>
          <span>
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} className={i === 9 ? "chosen" : ""} />
            ))}
          </span>
        </span>
      </MiniBrowser>
      <span className="pm-proof-pin">{proposed ? <Check /> : <Search />}</span>
    </span>
  );
}

function RailCard({
  item,
  side,
  onReport,
  initiallyVisible,
}: {
  item: Sample;
  side: Side;
  onReport: Props["onReport"];
  initiallyVisible: boolean;
}) {
  const { icon: Icon, pitch } = treatment(item);
  return (
    <button
      type="button"
      className="pm-card"
      data-pm-card=""
      tabIndex={initiallyVisible ? 0 : -1}
      aria-hidden={!initiallyVisible}
      aria-label={
        "Open " +
        item.name +
        " sample report: " +
        (side === "signals" ? item.issue : pitch)
      }
      onClick={() => onReport(item)}
    >
      <span className="pm-card-top">
        <Icon size={12} strokeWidth={1.8} />
        <span>{item.industry}</span>
        <ArrowUpRight className="pm-open" size={11} />
      </span>
      <Artwork item={item} side={side} />
      <span className="pm-card-copy">
        <b>{side === "signals" ? item.issue : pitch}</b>
        <small>{item.name}</small>
      </span>
    </button>
  );
}

function MobileComparison({ onReport }: { onReport: Props["onReport"] }) {
  const [index, setIndex] = useState(0);
  const item = examples[index];
  const id = useId();
  return (
    <div className="pm-mobile">
      <div className="pm-mobile-heading">
        <b>Sample pitch preview</b>
        <span className="pm-mobile-nav">
          <button
            type="button"
            aria-controls={id}
            aria-label="Previous sample business"
            onClick={() =>
              setIndex((index + examples.length - 1) % examples.length)
            }
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-controls={id}
            aria-label="Next sample business"
            onClick={() => setIndex((index + 1) % examples.length)}
          >
            <ChevronRight size={16} />
          </button>
        </span>
      </div>
      <div className="pm-mobile-case" id={id}>
        <div>
          <span className="pm-mobile-identity">
            {item.name}
            <small>{item.industry}</small>
          </span>
          <div className="pm-mobile-pair">
            <div>
              <span>Website signal</span>
              <Artwork item={item} side="signals" />
              <b>{item.issue}</b>
            </div>
            <i>
              <ArrowRight size={13} />
            </i>
            <div>
              <span>Pitch idea</span>
              <Artwork item={item} side="pitches" />
              <b>{treatment(item).pitch}</b>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="pm-mobile-report"
          onClick={() => onReport(item)}
        >
          Open sample report <ArrowUpRight size={14} />
        </button>
      </div>
    </div>
  );
}

export function PitchMachine({ side, onReport, paused }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = frame.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    // Only cards actually on screen appear in the keyboard and screen-reader order.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target as HTMLButtonElement;
          const available = entry.intersectionRatio >= 0.78;
          card.tabIndex = available ? 0 : -1;
          card.setAttribute("aria-hidden", String(!available));
        }
      },
      { root, threshold: [0, 0.78, 1] },
    );
    root
      .querySelectorAll("[data-pm-card]")
      .forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, []);
  return (
    <aside
      className={"pitch-machine pm-" + side}
      data-paused={paused}
      aria-label={
        side === "signals" ? "Sample website signals" : "Sample pitch previews"
      }
    >
      <div className="pm-desktop">
        <div className="pm-caption">
          {side === "signals" ? (
            <>
              Sample site signals <ArrowUp size={13} />
            </>
          ) : (
            <>
              Sample pitch ideas <ArrowDown size={13} />
            </>
          )}
        </div>
        <div className="pm-frame" ref={frame}>
          <div className="pm-columns">
            {[0, 1].map((col) => {
              const order = Array.from(
                { length: examples.length },
                (_, i) => examples[(2 * i + col) % examples.length],
              );
              return (
                <div
                  className="pm-track"
                  key={col}
                  style={
                    { "--pm-duration": (col ? 69 : 76) + "s" } as CSSProperties
                  }
                >
                  {[0, 1].map((copy) => (
                    <div className="pm-cycle" key={copy}>
                      {order.map((item, i) => (
                        <RailCard
                          key={item.name}
                          item={item}
                          side={side}
                          onReport={onReport}
                          initiallyVisible={copy === 0 && i < 2}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {side === "pitches" && <MobileComparison onReport={onReport} />}
    </aside>
  );
}

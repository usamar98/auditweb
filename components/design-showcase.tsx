"use client";
import {
  useId,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronsLeftRight,
  GalleryHorizontalEnd,
  Grid2X2,
  Leaf,
  Monitor,
  PanelTop,
  Smartphone,
  SquareSplitHorizontal,
  Trees,
} from "lucide-react";
import { designConcepts, type DesignConcept } from "./design-concepts";

type Mode = "Original" | "Compare" | "Redesign";
const compactMedia = "(max-width: 530px)";
function listenForViewport(change: () => void) {
  const query = window.matchMedia(compactMedia);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}
const isCompact = () => window.matchMedia(compactMedia).matches;
const desktopServerDefault = () => false;

function Original({ item }: { item: DesignConcept }) {
  return (
    <div className="dc-original" aria-hidden="true">
      <div className="dc-old-top">{item.name}</div>
      <div className="dc-old-nav">
        Home <i /> About us <i /> Services <i /> Contact
      </div>
      <div className="dc-old-body">
        <strong>{item.originalTitle}</strong>
        <p>{item.originalText}</p>
        <div className="dc-old-columns">
          <div className="dc-old-image">
            <Image src={item.image} fill sizes="320px" alt="" />
          </div>
          <div>
            <b>Our services</b>
            {item.links.map((link) => (
              <span key={link}>{link}</span>
            ))}
          </div>
        </div>
        <small>Contact us for more information.</small>
      </div>
    </div>
  );
}

function Proposed({ item }: { item: DesignConcept }) {
  const garden = item.id === "garden";
  return (
    <div className={"dc-proposed dc-" + item.id} aria-hidden="true">
      <div className="dc-sample-nav">
        <span className="dc-wordmark">
          {garden ? <Trees /> : <Grid2X2 />}
          {item.name}
        </span>
        <span className="dc-sample-navlinks">
          {garden ? "Gardens" : "Work"} <i /> Studio
        </span>
      </div>
      <div className="dc-site-hero">
        <div className="dc-site-image">
          <Image
            src={item.image}
            fill
            alt=""
            loading={garden ? "eager" : "lazy"}
            sizes="(max-width: 760px) 92vw, 760px"
          />
        </div>
        <div className="dc-site-text">
          <span className="dc-site-trade">
            {garden ? "RESIDENTIAL LANDSCAPES" : "FURNITURE & FITTED JOINERY"}
          </span>
          <strong>
            {item.headline[0]}
            <em>{item.headline[1]}</em>
          </strong>
          <p>{item.introduction}</p>
          <span className="dc-site-link">
            {item.action} <ArrowUpRight />
          </span>
        </div>
      </div>
    </div>
  );
}

export function DesignShowcase() {
  const [selected, setSelected] = useState<DesignConcept>(designConcepts[0]);
  const [mode, setMode] = useState<Mode>("Redesign");
  const compact = useSyncExternalStore(
    listenForViewport,
    isCompact,
    desktopServerDefault,
  );
  const [chosenViewport, setMobile] = useState<boolean | null>(null);
  const mobile = chosenViewport ?? compact;
  const [position, setPosition] = useState(44);
  const sliderId = useId();
  const modes: Mode[] = ["Original", "Compare", "Redesign"];
  return (
    <main className="dc-page">
      <section className="frame dc-intro">
        <div>
          <p className="dc-kicker">
            <SquareSplitHorizontal size={15} /> Redesign studio
          </p>
          <h1>
            Website redesigns,
            <br />
            <em>side by side.</em>
          </h1>
        </div>
        <div className="dc-intro-copy">
          <p>
            Compare two fictional homepages with their redesign concepts.
            Switch between mobile and desktop to see where each design places
            the service description and inquiry link.
          </p>
          <Link className="dc-primary" href="/dashboard/redesigns">
            Open redesign studio <ArrowUpRight size={17} />
          </Link>
        </div>
      </section>
      <section
        className="frame dc-showcase"
        aria-label="Interactive sample concepts"
      >
        <div className="dc-library-heading">
          <h2>Concept library</h2>
          <span>Fictional businesses · Sample designs</span>
        </div>
        <div
          className="dc-picker"
          role="group"
          aria-label="Choose a sample business"
        >
          {designConcepts.map((item) => (
            <button
              type="button"
              className={
                item.id === selected.id ? "dc-pick selected" : "dc-pick"
              }
              key={item.id}
              aria-pressed={item.id === selected.id}
              onClick={() => {
                setSelected(item);
                setPosition(44);
              }}
            >
              <span className="dc-pick-photo">
                <Image src={item.image} fill sizes="84px" alt="" />
              </span>
              <span className="dc-pick-info">
                <b>{item.name}</b>
                <small>{item.trade}</small>
              </span>
              {item.id === selected.id ? (
                <Check size={15} className="dc-pick-icon" />
              ) : (
                <ArrowUpRight size={15} className="dc-pick-icon" />
              )}
            </button>
          ))}
        </div>
        <div className="dc-workbench">
          <div className="dc-work-area">
            <div className="dc-toolbar">
              <div
                className="dc-modes"
                role="group"
                aria-label="Preview version"
              >
                {modes.map((option) => (
                  <button
                    type="button"
                    key={option}
                    aria-pressed={mode === option}
                    onClick={() => setMode(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <div
                className="dc-devices"
                role="group"
                aria-label="Preview viewport"
              >
                <button
                  type="button"
                  title="Desktop viewport"
                  aria-label="Desktop viewport"
                  aria-pressed={!mobile}
                  onClick={() => setMobile(false)}
                >
                  <Monitor size={16} aria-hidden="true" /> Desktop
                </button>
                <button
                  type="button"
                  title="Mobile viewport"
                  aria-label="Mobile viewport"
                  aria-pressed={mobile}
                  onClick={() => setMobile(true)}
                >
                  <Smartphone size={16} aria-hidden="true" /> Mobile
                </button>
              </div>
            </div>
            <div className={"dc-field" + (mobile ? " dc-phone-field" : "")}>
              <div
                className={"dc-browser" + (mobile ? " dc-phone" : "")}
                style={{ "--reveal": position + "%" } as CSSProperties}
              >
                <div className="dc-chrome">
                  <span>
                    <i />
                    <i />
                    <i />
                  </span>
                  <small>{selected.domain}</small>
                  <span>
                    <PanelTop size={11} />
                  </span>
                </div>
                <div
                  className="dc-canvas"
                  role="img"
                  aria-label={
                    selected.name +
                    " " +
                    mode.toLowerCase() +
                    " sample. " +
                    (mode === "Original"
                      ? selected.originalTitle
                      : selected.headline.join(" ") + " " + selected.alt)
                  }
                >
                  {mode === "Original" ? (
                    <Original item={selected} />
                  ) : (
                    <Proposed item={selected} />
                  )}
                  {mode === "Compare" && (
                    <>
                      <div className="dc-before-layer">
                        <Original item={selected} />
                      </div>
                      <div className="dc-divider">
                        <span>
                          <ChevronsLeftRight size={17} />
                        </span>
                      </div>
                    </>
                  )}
                </div>
                {mode === "Compare" && (
                  <input
                    id={sliderId}
                    className="dc-overlay-slider"
                    type="range"
                    min="0"
                    max="100"
                    value={position}
                    aria-label="Original design reveal"
                    aria-valuetext={position + " percent original"}
                    onChange={(e) => setPosition(Number(e.currentTarget.value))}
                  />
                )}
              </div>
            </div>
            <div className="dc-status">
              {mode === "Compare" ? (
                <>
                  <ChevronsLeftRight size={14} />
                  <label htmlFor={sliderId}>
                    Drag to compare or use the arrow keys.
                  </label>
                </>
              ) : (
                <>
                  <GalleryHorizontalEnd size={14} />
                  <span>
                    {mode === "Original"
                      ? "Original sample homepage"
                      : "Proposed homepage concept"}
                  </span>
                </>
              )}
              <small>{mobile ? "Mobile" : "Desktop"}</small>
            </div>
          </div>
          <aside className="dc-notes" aria-label="Design notes">
            <span className="dc-note-label">
              <Leaf size={14} /> Design notes
            </span>
            <h2>{selected.name}</h2>
            <span className="dc-trade">{selected.trade}</span>
            <ol>
              {selected.notes.map(([title, body]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </li>
              ))}
            </ol>
          </aside>
        </div>
        <div className="dc-next">
          <div>
            <h2>Build a concept for your prospect.</h2>
            <p>
              Start with a website audit, edit the proposed design and include
              it in your sales proposal.
            </p>
          </div>
          <Link href="/dashboard/audits/new" className="dc-primary">
            Start an audit <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </main>
  );
}

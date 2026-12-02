"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CirclePlay,
  Clock3,
  Code2,
  Compass,
  FileSearch,
  Minus,
  MousePointer2,
  Plus,
} from "lucide-react";
import { type Sample } from "@/lib/marketing";
import {
  formatOfferPrice,
  LIFETIME_ENDS_AT,
  LIFETIME_ENDS_AT_MS,
  MONTHLY_PACKAGE_ALLOWANCE,
  type OfferId,
} from "@/lib/pricing";
import { Pricing } from "../offer-cards";
import { useActiveOffer } from "../use-active-offer";
import { SampleReport } from "../opportunity-demo";
import { PitchMachine } from "./pitch-machine";
import { HomeMarket, PitchWalkthrough } from "./market-section";
import { AgencySections } from "./agency-sections";

const services = [
  { label: "website redesigns", icon: Code2 },
  { label: "local SEO", icon: Compass },
  { label: "conversion fixes", icon: MousePointer2 },
];
function Hero({ onReport }: { onReport: (item: Sample) => void }) {
  const hero = useRef<HTMLElement>(null);
  const [running, setRunning] = useState(false);
  const [service, setService] = useState(0);

  useEffect(() => {
    const node = hero.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;
    const update = () =>
      setRunning(inView && !document.hidden && !preference.matches);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    preference.addEventListener("change", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      preference.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setService((i) => (i + 1) % services.length);
    }, 4400);
    return () => window.clearInterval(timer);
  }, [running]);
  const { label, icon: Icon } = services[service];
  return (
    <section
      ref={hero}
      className="launch-hero"
      aria-labelledby="launch-title"
      data-motion={running ? "running" : "paused"}
    >
      <div className="launch-hero-grid">
        <div className="launch-wing launch-wing-left">
          <PitchMachine side="signals" onReport={onReport} />
        </div>
        <div className="launch-lead">
          <div className="launch-hero-tag">
            <span /> For web design and marketing agencies
          </div>
          <h1 id="launch-title">
            <span>Find clients.</span> <span>Show them what’s possible.</span>{" "}
            <span>Win more projects.</span>
          </h1>
          <div className="launch-service">
            Pitch{" "}
            <span key={label}>
              <Icon size={23} strokeWidth={1.8} />
              {label}
            </span>
          </div>
          <p>
            Discover public requests for digital services, uncover website
            improvements, and turn the evidence into a redesign and a proposal
            from one workspace.
          </p>
          <div className="launch-actions">
            <Link className="launch-button launch-primary" href="/register">
              Find My Next Client <ArrowRight size={16} />
            </Link>
            <a className="launch-button launch-secondary" href="#workflow">
              <CirclePlay size={17} /> See how it works
            </a>
          </div>
          <div className="launch-trial">
            <Check size={14} /> First limited audit free <i /> No credit card
          </div>
        </div>
        <div className="launch-wing launch-wing-right">
          <PitchMachine side="pitches" onReport={onReport} />
        </div>
      </div>
    </section>
  );
}

function OfferClock({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const left = Math.max(0, Math.floor((LIFETIME_ENDS_AT_MS - now) / 1000));
  const values = [
    Math.floor(left / 86400),
    Math.floor(left / 3600) % 24,
    Math.floor(left / 60) % 60,
    left % 60,
  ];
  return (
    <div className="launch-countdown">
      <Clock3 size={19} />
      <div>
        <b>Lifetime offer closes</b>
        <time dateTime={LIFETIME_ENDS_AT}>
          December 16, 2026 · 11:59 pm PKT
        </time>
      </div>
      <div className="launch-digits" aria-hidden="true">
        {["Days", "Hrs", "Min", "Sec"].map((unit, i) => (
          <span key={unit}>
            <b>{String(values[i]).padStart(2, "0")}</b>
            {unit}
          </span>
        ))}
      </div>
    </div>
  );
}
const faq = [
  [
    "What does SiteToPitch check in a website audit?",
    "SiteToPitch checks the public page for headings, metadata, forms, contact links and other signals. Each finding names the source page and suggested improvement so you can verify the issue before pitching the work.",
  ],
  [
    "Can I bring my own list of businesses?",
    "Yes. Add a website, paste URLs or import a CSV into your workspace. You can research prospects in your own industry and location.",
  ],
  [
    "What goes into a sales package?",
    "A sales package covers one prospect’s website audit, editable redesign concept and proposal. You can publish the proposal by link. Paid workspaces can add agency branding and export a PDF.",
  ],
  [
    "How do the lifetime and monthly offers work?",
    `Lifetime access costs ${formatOfferPrice("lifetime")} once through December 16, 2026, Pakistan time. Monthly access opens December 17 at ${formatOfferPrice("monthly")} per month. Both include ${MONTHLY_PACKAGE_ALLOWANCE} packages per month. Lifetime buyers keep their access when the offer ends.`,
  ],
  [
    "Who sends the proposal to the prospect?",
    "Your agency sends the pitch. SiteToPitch prepares an outreach draft you can edit and a proposal link you can share or revoke.",
  ],
  [
    "What can I try before paying?",
    "The free workspace includes three prospects and one limited audit. Use the audit to create a concept and publish a SiteToPitch-branded proposal. The sample reports on this page are open to everyone.",
  ],
] as const;

const acquisitionExamples = [
  {
    tab: "Buying request",
    title: "A buyer has asked for a website partner",
    description:
      "Active Buyer Radar separates open procurement notices from businesses that simply have room to improve. Follow the original notice and check its deadline.",
    example: "A local council requests a new accessible website.",
    detail: "Evidence to check",
    result: "Published tender, submission deadline and requested service",
  },
  {
    tab: "Competitor gap",
    title: "Show the owner a difference they can see",
    description:
      "Compare up to three audited competitors, inspect the underlying evidence and attach the comparison to the prospect’s proposal.",
    example:
      "A roofer’s homepage offers a phone number. Two nearby peers also offer online estimates.",
    detail: "Pitch opportunity",
    result: "Show how a short quote form could fit the prospect’s mobile page",
  },
  {
    tab: "Sales package",
    title: "Choose which businesses deserve a pitch",
    description:
      "Review ranked prospects before generating a batch of private redesigns, outreach drafts and proposals. You decide which ones to publish.",
    example: "An agency reviews ten businesses and selects two to pitch.",
    detail: "Prepared for review",
    result:
      "A concept, an evidence-based message and a branded proposal for each selection",
  },
] as const;
function AcquisitionDemo() {
  const [index, setIndex] = useState(0),
    item = acquisitionExamples[index];
  return (
    <section
      className="launch-frame acquisition-example"
      aria-labelledby="acquisition-title"
    >
      <div>
        <h2 id="acquisition-title">From an opportunity to a client proposal</h2>
        <div
          className="acquisition-options"
          role="group"
          aria-label="Explore the acquisition workflow"
        >
          {acquisitionExamples.map((s, i) => (
            <button
              key={s.tab}
              type="button"
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
            >
              {s.tab}
            </button>
          ))}
        </div>
        <h3>{item.title}</h3>
        <p>{item.description}</p>
      </div>
      <div className="acquisition-sample" aria-live="polite">
        <small>Illustrative example</small>
        <p>{item.example}</p>
        <strong>{item.detail}</strong>
        <p>{item.result}</p>
      </div>
    </section>
  );
}
export function HomeContent({
  initial,
  startedAt,
}: {
  initial: OfferId;
  startedAt: number;
}) {
  const [sample, setSample] = useState<Sample | null>(null);
  const active = useActiveOffer(initial) ?? initial;
  return (
    <>
      <Hero onReport={setSample} />
      <HomeMarket onReport={setSample} />
      <PitchWalkthrough onReport={setSample} />
      <AcquisitionDemo />
      <AgencySections onReport={setSample} />
      <section id="pricing" className="launch-pricing">
        <div className="launch-frame">
          <div className="launch-center-head">
            <div className="launch-kicker">
              <span /> Pricing
            </div>
            <h2>
              {active === "lifetime" ? (
                <>
                  One payment.
                  <br />A lifetime of pitches.
                </>
              ) : (
                <>
                  Your agency workspace,
                  <br />
                  billed monthly.
                </>
              )}
            </h2>
            <p>
              From the first website check to the proposal you send. Both offers
              include {MONTHLY_PACKAGE_ALLOWANCE} sales packages a month.
            </p>
          </div>
          {active === "lifetime" && <OfferClock startedAt={startedAt} />}
          <Pricing initial={initial} />
        </div>
      </section>
      <section id="faq" className="launch-questions launch-frame">
        <div>
          <div className="launch-kicker">
            <span /> Support
          </div>
          <h2>
            Frequently asked
            <br />
            questions.
          </h2>
          <Link className="launch-text-link" href="/contact">
            Contact SiteToPitch <ArrowUpRight size={15} />
          </Link>
        </div>
        <div className="launch-faq-list">
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={17} />
                <Minus size={17} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="launch-final">
        <div className="launch-frame">
          <span className="launch-final-icon" aria-hidden="true">
            <FileSearch size={26} />
          </span>
          <h2>Start with one website.</h2>
          <p>Find a concrete improvement. Give the owner a reason to reply.</p>
          <Link className="launch-button launch-primary" href="/register">
            Find your first opportunity <ArrowRight size={16} />
          </Link>
        </div>
      </section>
      {sample && <SampleReport item={sample} onClose={() => setSample(null)} />}
    </>
  );
}

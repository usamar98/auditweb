"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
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
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { type Sample } from "@/lib/marketing";
import {
  LIFETIME_ENDS_AT,
  LIFETIME_ENDS_AT_MS,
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
const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(notify: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
function Hero({ onReport }: { onReport: (item: Sample) => void }) {
  const reduced = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(motionQuery).matches,
    () => false,
  );
  const [preference, setPreference] = useState<boolean | null>(null);
  const [service, setService] = useState(0);
  const paused = preference ?? reduced;
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setService((i) => (i + 1) % services.length);
    }, 4400);
    return () => window.clearInterval(timer);
  }, [paused]);
  const { label, icon: Icon } = services[service];
  return (
    <section className="launch-hero" aria-labelledby="launch-title">
      <div className="launch-hero-grid">
        <div className="launch-wing launch-wing-left">
          <PitchMachine side="signals" paused={paused} onReport={onReport} />
        </div>
        <div className="launch-lead">
          <div className="launch-hero-tag">
            <span /> The agency prospecting workspace
          </div>
          <h1 id="launch-title">
            <span>Find your next client</span>{" "}
            <span>before your competitors do.</span>
          </h1>
          <div className="launch-service">
            Pitch{" "}
            <span key={label}>
              <Icon size={23} strokeWidth={1.8} />
              {label}
            </span>
          </div>
          <p>
            Find a business with a website problem you can solve. Bring the
            owner an audit, a redesign concept and a proposal tailored to their
            site.
          </p>
          <div className="launch-actions">
            <a className="launch-button launch-primary" href="#opportunities">
              Explore opportunities <ArrowRight size={16} />
            </a>
            <a className="launch-button launch-secondary" href="#workflow">
              <CirclePlay size={17} /> See how it works
            </a>
          </div>
          <div className="launch-trial">
            <Check size={14} /> First limited audit free <i /> No credit card
          </div>
          <button
            type="button"
            className="launch-motion"
            aria-label={paused ? "Play hero motion" : "Pause hero motion"}
            onClick={() => setPreference(!paused)}
          >
            {paused ? <Play size={11} /> : <Pause size={11} />}{" "}
            {paused ? "Play" : "Pause"} motion
          </button>
        </div>
        <div className="launch-wing launch-wing-right">
          <PitchMachine side="pitches" paused={paused} onReport={onReport} />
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
    "What does PitchAudit look for on a prospect’s website?",
    "The audit looks for problems a visitor can encounter, such as a missing estimate link, a long inquiry form or a service page with unclear information. You can inspect the observations and decide which problem is worth pitching.",
  ],
  [
    "Can I bring my own list of businesses?",
    "Yes. Add a website, paste URLs or import a CSV into your workspace. You can research prospects in your own industry and location.",
  ],
  [
    "What goes into a sales package?",
    "Each package includes one prospect’s website audit, an editable redesign concept and a proposal. You can share a proposal by link or export a PDF with paid access.",
  ],
  [
    "How do the lifetime and monthly offers work?",
    "Lifetime access costs $199 once through December 16, 2026, Pakistan time. The $99 monthly subscription opens December 17. Both include 60 packages per month. Lifetime buyers keep their access when the offer ends.",
  ],
  [
    "Does PitchAudit contact prospects for me?",
    "You decide when and how to contact the business. PitchAudit prepares findings, proposal material and outreach drafts for you to review and send.",
  ],
  [
    "What can I try before paying?",
    "The free workspace includes three prospects, one limited audit and a redesign preview. You can also open any sample report on this page without an account.",
  ],
] as const;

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
              include 60 sales packages a month.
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
            Contact PitchAudit <ArrowUpRight size={15} />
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

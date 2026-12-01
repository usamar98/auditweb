"use client";
import { useState } from "react";
import { Button } from "./ui/button";
import Link from "next/link";
import {
  Radar,
  FileText,
  Check,
  ScanLine,
  PenTool,
  Search,
  MousePointer2,
  Laptop,
  ChevronDown,
  Building2,
  PanelsTopLeft,
  Gauge,
  Sparkles,
  Layers3,
} from "lucide-react";
import {
  RadarPanel,
  Explorer,
  SampleReport,
  flowSteps,
} from "./opportunity-demo";
import { cases, examples, type Sample } from "@/lib/marketing";

export function Workflow() {
  return (
    <div className="flow-grid">
      {flowSteps.map(({ icon: Icon, name, copy }) => (
        <div key={name}>
          <Icon size={24} />
          <h3>{name}</h3>
          <p>{copy}</p>
        </div>
      ))}
    </div>
  );
}
export function Pricing() {
  const [annual, setAnnual] = useState(true);
  return (
    <div className="pricing-block">
      <div className="cycle-control" aria-label="Billing period">
        {["Annually", "Monthly"].map((t, i) => (
          <button
            key={t}
            aria-pressed={annual === (i === 0)}
            onClick={() => setAnnual(i === 0)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="plan-grid">
        {[
          {
            name: "Free",
            price: 0,
            copy: "Try the workflow on a real prospect.",
            features: [
              "3 prospect opportunities",
              "1 limited website audit",
              "Limited redesign preview",
            ],
          },
          {
            name: "Professional",
            price: annual ? 399 : 49,
            copy: "Build a repeatable pitching workflow.",
            features: [
              "20 sales packages each month",
              "Full website analysis and redesigns",
              "Branded proposals and PDF export",
            ],
          },
          {
            name: "Agency",
            price: annual ? 799 : 99,
            copy: "Run a higher-volume agency pipeline.",
            features: [
              "60 sales packages each month",
              "Bulk analysis and monitoring",
              "Proposal engagement analytics",
            ],
          },
        ].map((p) => (
          <article
            className={
              "plan-card " + (p.name === "Professional" ? "plan-featured" : "")
            }
            key={p.name}
          >
            <h3>{p.name}</h3>
            <p>{p.copy}</p>
            <div className="plan-price">
              ${p.price}
              <small>{p.price ? (annual ? "/ year" : "/ month") : ""}</small>
            </div>
            <ul>
              {p.features.map((f) => (
                <li key={f}>
                  <Check size={15} />
                  {f}
                </li>
              ))}
            </ul>
            <Link
              href={
                "/register?plan=" +
                p.name.toLowerCase() +
                "&cycle=" +
                (annual ? "year" : "month")
              }
              className={
                "pa-btn " +
                (p.name === "Professional"
                  ? "pa-btn-primary"
                  : "pa-btn-outline")
              }
            >
              {p.price ? "Choose " + p.name : "Start free"}
            </Link>
          </article>
        ))}
      </div>
      <p className="price-note">
        One sales package covers an audit, redesign concept and proposal for one
        prospect. Add 5 package credits for $49.
      </p>
    </div>
  );
}
export const questions = [
  [
    "Can I start with my own prospects?",
    "Yes. Enter a website, paste a list of URLs or import a CSV into your workspace. Bring your own list even when a discovery provider is unavailable.",
  ],
  [
    "How does PitchAudit score opportunities?",
    "The score combines observable website needs, conversion opportunities, commercial signals, service fit and evidence quality. Each audit includes a breakdown.",
  ],
  [
    "Does a tracking pixel mean a company is running ads?",
    "A detected tag is recorded as a technology signal. Confirmed advertising requires separate evidence.",
  ],
  [
    "Can I try PitchAudit before subscribing?",
    "The free plan includes three prospects, one limited website audit and a redesign preview. You can also explore the illustrated reports or use a free tool.",
  ],
];
export function Faq({ items = questions }: { items?: string[][] }) {
  return (
    <div className="faq-list">
      {items.map(([q, a]) => (
        <details key={q}>
          <summary>
            {q}
            <ChevronDown size={18} />
          </summary>
          <p>{a}</p>
        </details>
      ))}
    </div>
  );
}
export function FinalCta() {
  return (
    <section className="final-cta">
      <div className="frame">
        <div>
          <h2>Find a prospect worth pitching.</h2>
          <p>Start with a website and build a proposal around what you find.</p>
        </div>
        <Link href="/register" className="pa-btn pa-btn-lime">
          <ScanLine size={17} />
          Find Your First Opportunity
        </Link>
      </div>
    </section>
  );
}
export function HomeContent() {
  const [sample, setSample] = useState<Sample | null>(null);
  return (
    <>
      <section className="hero">
        <div className="hero-grid" aria-hidden="true" />
        <div className="frame hero-inner">
          <div className="hero-copy">
            <div className="hero-label">
              <span className="label-pulse" />
              Opportunity intelligence for agencies
            </div>
            <h1>
              <span>Find your next client</span> <span>before your</span>{" "}
              <span className="hero-accent">competitors do.</span>
            </h1>
            <p>
              Discover businesses with website gaps, qualify them with real
              evidence, and turn opportunities into personalized sales
              proposals.
            </p>
            <div className="hero-actions">
              <Link className="pa-btn pa-btn-primary" href="/register">
                <Radar size={17} />
                Find Your First Opportunity
              </Link>
              <Button variant="outline" onClick={() => setSample(examples[0])}>
                <FileText size={16} />
                Explore a Sample Report
              </Button>
            </div>
            <div className="hero-notes">
              <span>
                <Check />
                Free to start
              </span>
              <i />
              <span>
                <Check />
                No credit card required
              </span>
            </div>
          </div>
          <RadarPanel onReport={setSample} />
        </div>
      </section>
      <aside className="audience-strip">
        <div className="frame">
          <small>Built for</small>
          {[
            { i: PenTool, t: "Web design agencies" },
            { i: Search, t: "SEO agencies" },
            { i: MousePointer2, t: "PPC agencies" },
            { i: Laptop, t: "Freelancers" },
          ].map(({ i: Icon, t }) => (
            <span key={t}>
              <Icon size={19} strokeWidth={1.6} />
              {t}
            </span>
          ))}
        </div>
      </aside>
      <Explorer onReport={setSample} />
      <section className="home-section band" id="workflow">
        <div className="frame">
          <div className="section-label">
            <span />
            The workflow
          </div>
          <h2>From first signal to sales proposal.</h2>
          <p className="section-intro">
            A list of domains leaves you guessing what to pitch. Start with a
            visible problem, then show the business how you would solve it.
          </p>
          <Workflow />
        </div>
      </section>
      <section className="home-section">
        <div className="frame">
          <div className="section-label">
            <span />
            Inside a sales package
          </div>
          <h2>Show the work behind your pitch.</h2>
          <div className="demo-features">
            {[
              {
                i: Gauge,
                title: "Website analysis",
                desc: "Inspect the observations and recommended service in a sample audit.",
                tab: 0,
              },
              {
                i: PanelsTopLeft,
                title: "Redesign concepts",
                desc: "Compare the existing inquiry path with a proposed first screen.",
                tab: 1,
              },
              {
                i: FileText,
                title: "Personalized proposals",
                desc: "See how a finding becomes a prospect-specific project scope.",
                tab: 2,
              },
            ].map(({ i: Icon, title, desc, tab }) => (
              <Link
                href={
                  "/examples?view=" + ["audit", "redesign", "proposal"][tab]
                }
                key={title}
                className="resource-card"
              >
                <Icon />
                <h3>{title}</h3>
                <p>{desc}</p>
                <span className="text-action">Explore example</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <section className="home-section band">
        <div className="frame industry-split">
          <div>
            <div className="section-label">
              <span />
              Use cases
            </div>
            <h2>Match your pitch to your market.</h2>
            <p className="section-intro">
              Find the signals that matter to the services you sell.
            </p>
          </div>
          <div className="use-links">
            {cases.map((c, i) => (
              <Link key={c.slug} href={"/use-cases/" + c.slug}>
                {i % 3 === 0 ? (
                  <Building2 size={18} />
                ) : i % 3 === 1 ? (
                  <Sparkles size={18} />
                ) : (
                  <Layers3 size={18} />
                )}{" "}
                {c.name}
              </Link>
            ))}
          </div>
        </div>
      </section>
      <section className="home-section" id="pricing">
        <div className="frame">
          <div className="section-label">
            <span />
            Pricing
          </div>
          <h2>A plan for your pipeline.</h2>
          <Pricing />
        </div>
      </section>
      <section className="home-section band">
        <div className="frame faq-split">
          <div className="section-label">
            <span />
            FAQ
          </div>
          <div>
            <h2>Questions, answered.</h2>
            <Faq />
          </div>
        </div>
      </section>
      <FinalCta />
      {sample && <SampleReport item={sample} onClose={() => setSample(null)} />}
    </>
  );
}

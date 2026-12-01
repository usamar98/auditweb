"use client";
import { useState } from "react";
import { Button } from "./ui/button";
import Link from "next/link";
import {
  Crosshair,
  FileText,
  ArrowRight,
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

import { Pricing } from "./offer-cards";
import { ConceptPreview } from "./concept-preview";
import type { OfferId } from "@/lib/pricing";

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
    "Can I try PitchAudit before buying?",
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
export function HomeContent({ initial }: { initial: OfferId }) {
  const [sample, setSample] = useState<Sample | null>(null);
  return (
    <>
      <section className="studio-hero">
        <div className="frame studio-hero-inner">
          <div className="studio-intro">
            <div className="studio-label">
              <span /> Website prospecting for agencies
            </div>
            <h1>
              Find your next client before your <em>competitors do.</em>
            </h1>
            <p>
              Spot a business losing inquiries to its website. Show the owner
              what you’d change with an audit, a redesign and a proposal built
              for their business.
            </p>
            <div className="hero-actions">
              <Link href="/register" className="pa-btn pa-btn-primary">
                Find your first opportunity <ArrowRight size={17} />
              </Link>
              <Button variant="outline" onClick={() => setSample(examples[0])}>
                View sample report
              </Button>
            </div>
            <small className="studio-trial">
              Your first limited audit is free. No card needed.
            </small>
          </div>
          <ConceptPreview />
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
      <section className="market-story">
        <div className="frame market-story-inner">
          <div>
            <div className="studio-label">
              <Crosshair size={16} /> Opportunity radar
            </div>
            <h2>
              Pick a neighborhood.
              <br />
              <em>Find your opening.</em>
            </h2>
            <p>
              Explore our sample map of Austin. Select a business to see the
              website issue, the opportunity score and the pitch behind it.
            </p>
            <a className="story-link" href="#opportunities">
              Browse the sample prospects <ArrowRight size={16} />
            </a>
          </div>
          <RadarPanel onReport={setSample} />
        </div>
      </section>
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
          <h2>One workspace. Two ways in.</h2>
          <Pricing initial={initial} />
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

"use client";
import Link from "next/link";
import { ChevronDown, ScanLine } from "lucide-react";
import { flowSteps } from "./opportunity-demo";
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

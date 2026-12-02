import Link from "next/link";
import {
  ChevronDown,
  FileText,
  PanelTop,
  Radar,
  ScanLine,
  Target,
} from "lucide-react";

const flowSteps = [
  {
    icon: Radar,
    name: "Add a prospect",
    copy: "Enter a public website or bring a list of prospective clients into your workspace.",
  },
  {
    icon: Target,
    name: "Audit the page",
    copy: "Review the source page and evidence for each finding. Pick an issue your agency can fix.",
  },
  {
    icon: PanelTop,
    name: "Show the redesign",
    copy: "Edit the headline, layout and call to action in a homepage concept for the prospect.",
  },
  {
    icon: FileText,
    name: "Share a proposal",
    copy: "Set the project scope, price and timeline. Publish a proposal link you can revoke.",
  },
];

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
export function Faq({ items }: { items: string[][] }) {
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

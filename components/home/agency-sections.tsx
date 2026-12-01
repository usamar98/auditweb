"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Braces,
  Check,
  CodeXml,
  FileText,
  Gauge,
  Globe2,
  Layers2,
  Link2,
  MapPin,
  Monitor,
  MousePointer2,
  PanelTop,
  ScanLine,
  Search,
} from "lucide-react";
import { examples, type Sample } from "@/lib/marketing";
import "./agency-sections.css";

function DiscoveryIllustration() {
  return (
    <div className="pa-agency-art pa-agency-map" aria-hidden="true">
      <div className="pa-agency-map-streets" />
      <div className="pa-agency-map-point pa-agency-map-point-north" />
      <div className="pa-agency-map-point pa-agency-map-point-east" />
      <div className="pa-agency-map-query">
        <Search size={13} />
        Roofers in Austin
      </div>
      <div className="pa-agency-map-pin">
        <MapPin size={27} />
      </div>
    </div>
  );
}

function AuditIllustration() {
  return (
    <div className="pa-agency-art pa-agency-audit" aria-hidden="true">
      <div className="pa-agency-audit-sheet">
        <div className="pa-agency-mini-browser">
          <i />
          <i />
          <i />
        </div>
        <div className="pa-agency-mini-lines">
          <i />
          <i />
          <i />
        </div>
        <div className="pa-agency-inspect-rect">
          <i />
          <i />
          <i />
          <i />
        </div>
        <MousePointer2 className="pa-agency-mini-cursor" size={27} />
      </div>
      <span className="pa-agency-audit-note">
        <ScanLine size={13} />
        Missing quote link
      </span>
    </div>
  );
}

function ProposalIllustration() {
  return (
    <div className="pa-agency-art pa-agency-proposal" aria-hidden="true">
      <div className="pa-agency-proposal-shadow" />
      <div className="pa-agency-proposal-page">
        <FileText size={17} />
        <strong>Project proposal</strong>
        <span />
        <span />
      </div>
      <span className="pa-agency-proposal-note">
        <Link2 size={13} />
        Share link
        <Check size={12} />
      </span>
    </div>
  );
}

const steps = [
  {
    title: "Choose your prospects",
    text: "Search a market for businesses that fit your services, or bring a list of websites you already have in mind.",
    Illustration: DiscoveryIllustration,
  },
  {
    title: "Find an opening",
    text: "Inspect the website for an observable issue. Check the page evidence and decide whether the work is worth pitching.",
    Illustration: AuditIllustration,
  },
  {
    title: "Send a proposal",
    text: "Pair your findings with a design concept or a project scope. Share a branded proposal with the prospect.",
    Illustration: ProposalIllustration,
  },
];

const sources = [
  { label: "Website HTML", Icon: CodeXml, detail: "Headings, links and forms" },
  { label: "Browser capture", Icon: Monitor, detail: "The rendered page" },
  {
    label: "PageSpeed Insights",
    Icon: Gauge,
    detail: "Mobile and desktop performance",
  },
  {
    label: "Site technology",
    Icon: Braces,
    detail: "Visible platform and script signals",
  },
];

const agencyGuides = [
  {
    label: "Web design",
    slug: "client-acquisition-for-web-designers",
    Icon: PanelTop,
    title: "Give the redesign a reason.",
    check:
      "Look for a service page that introduces the business but leaves a visitor searching for a way to get in touch.",
    pitch:
      "Show the original page beside a concept that brings the inquiry button into view.",
  },
  {
    label: "SEO",
    slug: "sales-proposals-for-seo-agencies",
    Icon: Search,
    title: "Make the technical work tangible.",
    check:
      "Find a page with an unclear title, a missing description, or a heading that says little about the service.",
    pitch:
      "Quote the existing page and show the specific metadata or content changes you would make.",
  },
  {
    label: "Paid media",
    slug: "landing-page-audits-for-ppc-agencies",
    Icon: MousePointer2,
    title: "Follow the click to the landing page.",
    check:
      "Compare a supplied ad with the page it opens. See whether the promise, headline and next step line up.",
    pitch:
      "Propose a focused landing page test with one change and a measurable conversion goal.",
  },
];

const fieldReport = examples.find(
  (item) => item.name === "Oakline Landscaping",
);

function AgencyGuides() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const groupId = useId();
  const selectTab = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let next;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = agencyGuides.length - 1;
    if (event.key === "ArrowRight") next = (index + 1) % agencyGuides.length;
    if (event.key === "ArrowLeft")
      next = (index + agencyGuides.length - 1) % agencyGuides.length;
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };
  return (
    <section
      className="pa-agency-guides"
      id="use-cases"
      aria-labelledby="agency-use-cases-title"
    >
      <div className="pa-agency-guide-intro">
        <h2 id="agency-use-cases-title">
          Where agencies find their next project.
        </h2>
        <p>
          The same website can tell a designer, an SEO specialist and a media
          buyer three different stories.
        </p>
        <div
          className="pa-agency-tabs"
          role="tablist"
          aria-label="Choose your agency service"
        >
          {agencyGuides.map(({ label, Icon }, index) => (
            <button
              key={label}
              type="button"
              role="tab"
              id={groupId + "-tab-" + index}
              aria-selected={active === index}
              aria-controls={groupId + "-panel-" + index}
              tabIndex={active === index ? 0 : -1}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              onKeyDown={(event) => selectTab(event, index)}
              onClick={() => setActive(index)}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {agencyGuides.map((guide, index) => (
        <div
          key={guide.slug}
          className="pa-agency-guide-panel"
          id={groupId + "-panel-" + index}
          role="tabpanel"
          aria-labelledby={groupId + "-tab-" + index}
          hidden={active !== index}
          tabIndex={0}
        >
          <h3>{guide.title}</h3>
          <dl>
            <div>
              <dt>
                <ScanLine size={16} aria-hidden="true" />
                What to check
              </dt>
              <dd>{guide.check}</dd>
            </div>
            <div>
              <dt>
                <ArrowDownRight size={16} aria-hidden="true" />
                What to pitch
              </dt>
              <dd>{guide.pitch}</dd>
            </div>
          </dl>
          <Link
            className="pa-agency-text-link"
            href={"/use-cases/" + guide.slug}
          >
            Explore this use case
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      ))}
    </section>
  );
}

export function AgencySections({
  onReport,
}: {
  onReport: (item: Sample) => void;
}) {
  return (
    <div className="pa-agency">
      <div className="launch-frame">
        <section
          className="pa-agency-how"
          id="how-it-works"
          aria-labelledby="agency-how-title"
        >
          <h2 id="agency-how-title">How it works</h2>
          <ol className="pa-agency-steps">
            {steps.map(({ title, text, Illustration }, index) => (
              <li key={title}>
                <Illustration />
                <div className="pa-agency-step-title">
                  <span aria-hidden="true">0{index + 1}</span>
                  <h3>{title}</h3>
                </div>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section
          className="pa-agency-sources"
          id="evidence-sources"
          aria-labelledby="agency-source-title"
        >
          <div>
            <h2 id="agency-source-title">Inside the audit</h2>
            <p>See what each signal can tell you about a prospect’s website.</p>
          </div>
          <ul>
            {sources.map(({ label, Icon, detail }) => (
              <li key={label}>
                <Icon size={20} aria-hidden="true" />
                <div>
                  <strong>{label}</strong>
                  <span>{detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <AgencyGuides />
        {fieldReport && (
          <section
            className="pa-agency-field"
            id="field-report"
            aria-labelledby="agency-field-title"
          >
            <div className="pa-agency-field-photo">
              <Image
                src="/design/garden.webp"
                fill
                sizes="(max-width: 680px) 100vw, (max-width: 1279px) 50vw, 582px"
                alt="An oak shades a limestone garden path in the example landscaping portfolio"
              />
              <div className="pa-agency-field-caption">
                <Globe2 size={14} aria-hidden="true" />
                Oakline Landscaping<span>Austin, TX</span>
              </div>
            </div>
            <div className="pa-agency-field-copy">
              <span className="pa-agency-field-label">
                <Layers2 size={15} aria-hidden="true" />
                Fictional pitch example
              </span>
              <h2 id="agency-field-title">
                The gallery ends.
                <br />
                The inquiry should begin.
              </h2>
              <p>
                Oakline’s sample portfolio shows visitors what the landscaping
                team can build. After the last photo, there’s no way to request
                a consultation.
              </p>
              <p>
                The pitch adds a consultation link at the end of each project,
                right where the work has made its case.
              </p>
              <div className="pa-agency-field-actions">
                <button type="button" onClick={() => onReport(fieldReport)}>
                  Open sample report
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
                <Link className="pa-agency-text-link" href="/examples">
                  All examples
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

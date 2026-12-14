import type { AuditResult, Finding } from "../intelligence/types";

export const pipelineStages = [
  "Discovered",
  "Qualified",
  "Researched",
  "Pitch ready",
  "Contacted",
  "Replied",
  "Negotiation",
  "Won",
  "Lost",
] as const;
export const legacyStages = [
  "Audit completed",
  "Proposal generated",
  "Interested",
  "Meeting booked",
] as const;
export const supportedStages = [...pipelineStages, ...legacyStages] as const;

export function findingArea(f: Pick<Finding, "id" | "category">) {
  if (["contact", "form-fields"].includes(f.id)) return "Business inquiries";
  if (
    [
      "first-screen-cta",
      "overflow",
      "viewport",
      "large-image",
      "speed-mobile",
    ].includes(f.id)
  )
    return "Mobile experience";
  if (["description", "heading", "title"].includes(f.id))
    return "Website content";
  if (f.id === "local-business") return "Local SEO";
  if (["broken", "nav"].includes(f.id)) return "User experience";
  return (
    {
      SEO: "Technical SEO",
      Conversion: "Conversion optimization",
      Accessibility: "Accessibility",
      Performance: "Performance",
      Security: "Website maintenance",
    }[f.category] || f.category
  );
}

export function executiveSummary(audit: AuditResult) {
  const top = [...audit.findings].sort(
    (a, b) =>
      ["high", "medium", "low"].indexOf(a.severity) -
      ["high", "medium", "low"].indexOf(b.severity),
  )[0];
  return top
    ? `The reviewed page has ${audit.findings.length} recorded improvement${audit.findings.length === 1 ? "" : "s"}. Start with “${top.title}”. ${top.explanation} ${top.recommendation}`
    : "The checks found no issues in the observed sample. Review the customer's full journey before suggesting work.";
}

export type ResearchContact = {
  id?: string;
  kind: "email" | "phone" | "contact_page" | "social" | "decision_maker";
  value: string;
  source_url: string;
  observed_at: string;
  verification: string;
};
export function researchScores(
  audit: AuditResult | null,
  services: string[],
  contacts: ResearchContact[],
  buyerIntent: number | null,
) {
  const weighted = audit?.findings.reduce(
    (sum, f) => sum + { high: 18, medium: 9, low: 3 }[f.severity],
    0,
  );
  const relevant =
    audit?.findings.filter((f) =>
      services.some((s) =>
        s
          .toLowerCase()
          .split(/\W+/)
          .some(
            (word) =>
              word.length > 2 &&
              (f.service + " " + f.category).toLowerCase().includes(word),
          ),
      ),
    ) ?? [];
  const kinds = new Set(contacts.map((c) => c.kind));
  const measured = audit
    ? [
        !!audit.raw.title,
        audit.raw.performance.mobile?.score != null,
        !!audit.raw.rendered,
        audit.raw.checkedLinks.length > 0,
        !!audit.raw.robots,
      ].filter(Boolean).length
    : 0;
  return [
    {
      label: "Website improvement",
      value: weighted === undefined ? null : Math.min(100, weighted),
      reason: audit
        ? `${audit.findings.length} issues · high 18 points, medium 9, low 3, capped at 100.`
        : "Complete an audit for measured evidence.",
    },
    {
      label: "Agency relevance",
      value:
        audit && services.length
          ? audit.findings.length
            ? Math.round((relevant.length * 100) / audit.findings.length)
            : 0
          : null,
      reason: `${relevant.length} of ${audit?.findings.length || 0} findings match your selected service terms.`,
    },
    {
      label: "Buyer intent",
      value: buyerIntent,
      reason:
        buyerIntent == null
          ? "No scored buying request is linked."
          : "Based on the linked public request and its current status.",
    },
    {
      label: "Contactability",
      value: kinds.size
        ? Math.min(
            100,
            (kinds.has("email") ? 45 : 0) +
              (kinds.has("phone") ? 30 : 0) +
              (kinds.has("contact_page") ? 15 : 0) +
              (kinds.has("social") ? 10 : 0),
          )
        : null,
      reason: kinds.size
        ? Array.from(kinds).join(", ").replaceAll("_", " ")
        : "No sourced business contact on file.",
    },
    {
      label: "Evidence confidence",
      value: audit ? 20 * measured : null,
      reason: `${measured}/5 checks available: title, mobile score, rendered layout, link samples and crawl policy.`,
    },
  ];
}

export type ComparedSite = {
  id: string;
  name: string;
  url: string;
  date: string;
  audit: AuditResult;
  reviews?: number | null;
  reviewEvidence?: { url: string; date: string };
};
type Cell = string | number | null;
export type ComparisonReport = {
  sites: {
    id: string;
    name: string;
    url: string;
    date: string;
    reviewEvidence?: { url: string; date: string };
  }[];
  rows: { label: string; values: Cell[] }[];
  advantages: string[];
  weaknesses: string[];
  recommendations: string[];
  pitch: string;
  packages: string[];
};
export function compareAudits(
  subject: ComparedSite,
  peers: ComparedSite[],
): ComparisonReport {
  if (
    peers.length < 1 ||
    peers.length > 3 ||
    new Set([subject, ...peers].map((s) => s.id)).size !== peers.length + 1
  )
    throw new Error("Choose one to three distinct competitors.");
  const sites = [subject, ...peers];
  const rows: ComparisonReport["rows"] = [];
  const advantages: string[] = [],
    weaknesses: string[] = [];
  function metric(
    label: string,
    read: (s: ComparedSite) => Cell,
    higherBetter = false,
  ) {
    const values = sites.map(read);
    rows.push({ label, values });
    if (!higherBetter || typeof values[0] !== "number") return;
    const value = values[0],
      known = values.slice(1).filter((v): v is number => typeof v === "number");
    if (!known.length) return;
    const text = `${label}: ${subject.name} measured ${value}; comparable competitor measurements ranged from ${Math.min(...known)} to ${Math.max(...known)}.`;
    if (value < Math.min(...known)) weaknesses.push(text);
    if (value > Math.max(...known)) advantages.push(text);
  }
  metric(
    "Mobile performance (0–100)",
    (s) => s.audit.raw.performance.mobile?.score ?? null,
    true,
  );
  metric("Primary action visible on mobile", (s) =>
    s.audit.raw.rendered
      ? s.audit.raw.rendered.visiblePrimaryAction
        ? "Observed"
        : "Not observed"
      : null,
  );
  metric("Mobile content fits viewport", (s) =>
    s.audit.raw.rendered
      ? s.audit.raw.rendered.horizontalOverflow
        ? "Overflow observed"
        : "Fits"
      : null,
  );
  metric("Booking link on reviewed page", (s) =>
    s.audit.raw.links.booking ? "Observed" : "Not observed",
  );
  metric(
    "Business contact paths",
    (s) =>
      [
        s.audit.raw.links.phone && "Phone",
        s.audit.raw.links.email && "Email",
        s.audit.raw.forms.total > 0 && "Form",
      ]
        .filter(Boolean)
        .join(", ") || "None observed",
  );
  metric("Public review count", (s) => s.reviews ?? null);
  metric(
    "Linked service pages on reviewed page",
    (s) => s.audit.raw.servicePageCount ?? null,
    true,
  );
  metric("Page title", (s) => s.audit.raw.title || "No title observed");
  metric(
    "Description",
    (s) => s.audit.raw.description || "No description observed",
  );
  metric(
    "Technology signatures",
    (s) => s.audit.technologies.map((t) => t.name).join(", ") || "Unknown",
  );
  for (const [field, label] of [
    ["booking", "Booking links"],
    ["phone", "Click-to-call links"],
    ["email", "Email links"],
  ] as const) {
    const observed = peers.filter((p) => p.audit.raw.links[field]);
    if (observed.length && !subject.audit.raw.links[field])
      weaknesses.push(
        `${label} appeared on ${observed.map((p) => p.name).join(", ")}; none appeared on the sampled ${subject.name} page.`,
      );
    if (!observed.length && subject.audit.raw.links[field])
      advantages.push(
        `${subject.name} had ${label.toLowerCase()} on the sampled page; none appeared on the sampled competitor pages.`,
      );
  }
  const findings = [...subject.audit.findings]
    .sort(
      (a, b) =>
        ["high", "medium", "low"].indexOf(a.severity) -
        ["high", "medium", "low"].indexOf(b.severity),
    )
    .slice(0, 3);
  return {
    sites: sites.map(({ id, name, url, date, reviewEvidence }) => ({
      id,
      name,
      url,
      date,
      reviewEvidence,
    })),
    rows,
    advantages,
    weaknesses,
    recommendations: findings.map((f) => f.recommendation),
    packages: Array.from(new Set(findings.map((f) => f.service))),
    pitch: [
      `We compared ${subject.name} with ${peers.map((p) => p.name).join(", ")}.`,
      weaknesses[0] ||
        "The side-by-side report records which customer journeys could be measured.",
      findings[0]?.recommendation,
    ]
      .filter(Boolean)
      .join(" "),
  };
}
export function comparisonSection(report: ComparisonReport) {
  return [
    report.pitch,
    ...report.sites.map(
      (s) => s.name + " · " + s.url + " · " + s.date.slice(0, 10),
    ),
    ...report.rows
      .filter((r) => r.label !== "Public review count")
      .map(
        (r) =>
          r.label +
          " — " +
          r.values
            .map((v, i) => report.sites[i].name + ": " + (v ?? "Unknown"))
            .join(" | "),
      ),
    ...report.recommendations,
  ]
    .join("\n\n")
    .slice(0, 29000);
}

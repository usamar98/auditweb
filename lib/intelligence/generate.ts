import type {
  AuditResult,
  Finding,
  ProposalSection,
  Recommendations,
  RedesignSpec,
} from "./types";
import type { SalesTemplate } from "../sales/types";

type Input = { businessName: string; audit: AuditResult; agencyName?: string };
const verticals = [
  {
    match: /roof/i,
    name: "Roofing",
    noun: "roofing project",
    cta: "Request a roof assessment",
    services: [
      "Explore roofing work",
      "Discuss a roof concern",
      "Request an estimate",
    ],
    color: "#265747",
  },
  {
    match: /hvac|heating|cooling/i,
    name: "HVAC",
    noun: "heating or cooling need",
    cta: "Schedule a service inquiry",
    services: [
      "Explore heating services",
      "Explore cooling services",
      "Discuss maintenance",
    ],
    color: "#184e77",
  },
  {
    match: /plumb/i,
    name: "Plumbing",
    noun: "plumbing project",
    cta: "Request plumbing service",
    services: ["Discuss a repair", "Plan an installation", "Request a quote"],
    color: "#205f6d",
  },
  {
    match: /construct|contract/i,
    name: "Construction",
    noun: "building project",
    cta: "Discuss your project",
    services: [
      "Define your project",
      "Explore the process",
      "Request an estimate",
    ],
    color: "#70523d",
  },
  {
    match: /landscap|garden/i,
    name: "Landscaping",
    noun: "outdoor project",
    cta: "Plan a consultation",
    services: [
      "Plan an outdoor space",
      "Discuss garden care",
      "Request an estimate",
    ],
    color: "#365b38",
  },
  {
    match: /clean/i,
    name: "Cleaning",
    noun: "cleaning request",
    cta: "Request a cleaning quote",
    services: ["Share your space", "Discuss your schedule", "Request a quote"],
    color: "#246c70",
  },
  {
    match: /dental|dentist/i,
    name: "Dental clinics",
    noun: "dental visit",
    cta: "Request an appointment",
    services: ["Plan a first visit", "Ask about care", "Contact the practice"],
    color: "#296676",
  },
  {
    match: /restaurant|dining|cafe/i,
    name: "Restaurants",
    noun: "next visit",
    cta: "Plan your visit",
    services: ["Explore the menu", "Ask about reservations", "Get in touch"],
    color: "#795042",
  },
  {
    match: /real estate|realty|realtor/i,
    name: "Real estate",
    noun: "property search",
    cta: "Request a conversation",
    services: ["Discuss buying", "Discuss selling", "Book a consultation"],
    color: "#354d66",
  },
  {
    match: /.*/,
    name: "Professional services",
    noun: "next project",
    cta: "Get in touch",
    services: ["Explore services", "Discuss your needs", "Plan the next step"],
    color: "#24634d",
  },
];
export function makeRedesign(
  input: Input & {
    industry?: string;
    location?: string;
    direction?: "inquiry" | "services";
    audience?: string;
    service?: string;
    conversion?: string;
    brandColor?: string;
  },
): RedesignSpec {
  const v = verticals.find((entry) => entry.match.test(input.industry ?? ""))!;
  const relevant = input.audit.findings.some(
    (f) => f.category === "Conversion",
  );
  const selected = input.service?.trim();
  const business =
    input.businessName +
    (input.location?.trim() ? " in " + input.location.trim() : "");
  const serviceFirst = input.direction
    ? input.direction === "services"
    : !relevant;
  return {
    industry: v.name,
    headline:
      serviceFirst && input.direction
        ? "Explore " +
          (selected || v.name.toLowerCase()) +
          " with " +
          input.businessName
        : "Let’s plan your " + (selected || v.noun) + ".",
    description:
      "Tell " +
      business +
      " what you need and connect with the team to discuss the next step." +
      (input.audience?.trim()
        ? " This concept is designed for " + input.audience.trim() + "."
        : ""),
    cta: input.conversion?.trim() || v.cta,
    services: selected ? [selected, ...v.services.slice(1)] : [...v.services],
    benefits: [
      "A clear starting point",
      "Information in one place",
      "A direct way to get in touch",
    ],
    contact: "Contact " + input.businessName + " to discuss your request.",
    color:
      input.brandColor && /^#[\da-f]{6}$/i.test(input.brandColor)
        ? input.brandColor
        : v.color,
    font: "DM Sans",
    layout: serviceFirst ? "service-first" : "contact-first",
  };
}
const serviceOrder = (f: Finding) =>
  ({ high: 3, medium: 2, low: 1 })[f.severity];
export function defaultRecommendations(
  findings: Finding[],
  businessName: string,
): Recommendations {
  const top = [...findings]
    .sort((a, b) => serviceOrder(b) - serviceOrder(a))
    .slice(0, 4);
  return {
    source: "rules",
    promptVersion: "grounded-priority-v1",
    summary: top.length
      ? "The review of " +
        businessName +
        " surfaced " +
        findings.length +
        " observable improvement " +
        (findings.length === 1 ? "area" : "areas") +
        ". Start with " +
        top[0].title.toLowerCase() +
        "."
      : "The available checks produced no actionable findings on this page.",
    opportunities: top.map((f) => ({
      findingId: f.id,
      impact: f.explanation,
      action: f.recommendation,
    })),
    outreach: top.length
      ? "During a review of your website I observed the following: " +
        top[0].evidence +
        " Would you be open to discussing " +
        top[0].service.toLowerCase() +
        "?"
      : "Would it be useful to discuss your current website priorities?",
  };
}
export function makeOutreach(
  input: Input & {
    format?: string;
    tone?: string;
    service?: string;
    length?: "Short" | "Standard" | "Detailed";
  },
): string {
  const {
    businessName,
    agencyName = "our agency",
    audit,
    format = "",
    tone = "",
  } = input;
  const sorted = [...audit.findings].sort(
    (a, b) => serviceOrder(b) - serviceOrder(a),
  );
  const priority =
    audit.recommendations.opportunities?.map((x) => x.findingId) || [];
  const ordered = [
    ...priority
      .map((id) => sorted.find((f) => f.id === id))
      .filter((f): f is Finding => !!f),
    ...sorted.filter((f) => !priority.includes(f.id)),
  ];
  const requestedService = input.service?.toLowerCase().trim();
  const f =
    (requestedService
      ? ordered.find((item) =>
          item.service.toLowerCase().includes(requestedService),
        )
      : undefined) ??
    ordered.find((f) =>
      /seo/i.test(format)
        ? f.category === "SEO"
        : /ppc/i.test(format)
          ? f.category === "Conversion"
          : true,
    ) ??
    sorted[0];
  const greeting = /direct/i.test(tone)
    ? businessName + " team,"
    : /friendly/i.test(tone)
      ? "Hi " + businessName + " team,"
      : "Hello " + businessName + " team,";
  const ask = /consultative/i.test(tone)
    ? "How does that fit with your website priorities?"
    : /direct/i.test(tone)
      ? "Would you like a short proposal?"
      : "Would it be useful to explore this together?";
  if (!f) {
    const questions = /rfp/i.test(format)
      ? "Confirm the original request, scope, application requirements and deadline. Add only verified qualifications and agency-approved pricing."
      : "What are your priorities for " +
        (input.service?.trim() || "your website") +
        " this quarter?";
    return [greeting, questions, agencyName].join("\n\n");
  }
  const short = input.length === "Short",
    detailed = input.length === "Detailed";
  const next = detailed ? ordered.find((item) => item.id !== f.id) : undefined;
  const supporting = next
    ? "A further observation on " +
      next.pageUrl +
      ": " +
      next.evidence +
      " " +
      next.recommendation
    : detailed
      ? "Evidence source: " + f.pageUrl + " · " + audit.observedAt.slice(0, 10)
      : "";
  if (/rfp/i.test(format))
    return [
      "Response outline for " + businessName,
      short
        ? "1. Verify the request and deadline."
        : "1. Confirm the original request, eligibility, deadline and required response format.",
      "2. Relevant website observation: " + f.evidence + " (" + f.pageUrl + ")",
      "3. Proposed approach: " + f.recommendation,
      short
        ? ""
        : "4. Supply your team's verified qualifications, deliverables, price and timeline before submitting.",
      supporting,
    ]
      .filter(Boolean)
      .join("\n\n");
  if (/meeting intro/i.test(format))
    return [
      greeting,
      short
        ? ""
        : "For today's discussion, let's start with the goal of " +
          audit.url +
          ".",
      f.evidence,
      "I'd like to review " +
        f.recommendation +
        " What would a successful project look like for you?",
      supporting,
    ]
      .filter(Boolean)
      .join("\n\n");
  if (/call/i.test(format))
    return [
      short ? "" : "Ask about the website’s main business goal.",
      "Share the observed evidence: " + f.evidence,
      "Discuss this possible next step: " + f.recommendation,
      ask,
      supporting,
    ]
      .filter(Boolean)
      .join("\n");
  if (/linkedin/i.test(format))
    return (
      greeting +
      (short ? " " : " I reviewed " + audit.url + " and noticed this: ") +
      f.evidence +
      " " +
      ask +
      (supporting ? " " + supporting : "")
    );
  const intro = /proposal follow/i.test(format)
    ? "I wanted to check whether you have questions about the proposed scope"
    : /follow/i.test(format)
      ? "Following up on the website review"
      : /redesign/i.test(format)
        ? "I have a homepage concept to discuss"
        : /seo/i.test(format)
          ? "I reviewed the search presentation of your site"
          : /ppc/i.test(format)
            ? "I reviewed the path from landing page to inquiry"
            : "I took a look at your website";
  if (input.length === "Short")
    return [
      greeting,
      f.evidence + " (" + f.pageUrl + ")",
      ask,
      agencyName,
    ].join("\n");
  return (
    greeting +
    "\n\n" +
    intro +
    ". On " +
    f.pageUrl +
    ", I observed the following: " +
    f.evidence +
    "\n\n" +
    f.recommendation +
    (supporting ? "\n\n" + supporting : "") +
    " " +
    ask +
    "\n\n" +
    agencyName
  );
}
export function makeProposal(
  input: Input & {
    redesign?: RedesignSpec;
    currency?: string;
    bookingUrl?: string;
    contactEmail?: string;
    price?: number;
    timeline?: string;
    template?: SalesTemplate;
  },
): { title: string; sections: ProposalSection[] } {
  const { audit, businessName, agencyName = "Agency", redesign } = input;
  const sections: ProposalSection[] = [];
  const add = (key: string, title: string, body: string, enabled = true) =>
    sections.push({ key, title, body, enabled });
  add(
    "introduction",
    "Project proposal",
    agencyName +
      " prepared this website improvement proposal for " +
      businessName +
      ".",
  );
  add("business", "Website under review", businessName + "\n" + audit.url);
  add("summary", "Executive summary", audit.recommendations.summary);
  add(
    "screenshot",
    "Current website",
    "Website capture from the audit on " + audit.observedAt.slice(0, 10) + ".",
    Boolean(audit.raw.rendered),
  );
  add(
    "findings",
    "Verified observations",
    audit.findings
      .map((f) => f.title + " — " + f.evidence + " (" + f.pageUrl + ")")
      .join("\n\n") || "No actionable observations recorded.",
  );
  add(
    "opportunities",
    "Business opportunities",
    audit.recommendations.opportunities
      .map((o) => o.impact + " " + o.action)
      .join("\n\n") || "Discuss the business’s current website priorities.",
  );
  add(
    "services",
    "Recommended services",
    [...new Set(audit.findings.map((f) => f.service))].join("\n") ||
      "Website consultation",
  );
  add(
    "redesign",
    "Proposed design concept",
    redesign
      ? [redesign.headline, redesign.description, redesign.cta].join("\n\n")
      : "",
    Boolean(redesign),
  );
  add(
    "scope",
    "Proposed project scope",
    audit.findings
      .slice(0, 4)
      .map((f) => "• " + f.recommendation)
      .join("\n") || "Confirm project requirements together.",
  );
  add(
    "pricing",
    "Project investment",
    input.price != null
      ? new Intl.NumberFormat("en", {
          style: "currency",
          currency: input.currency ?? "USD",
        }).format(input.price)
      : "Pricing to be agreed after scope review.",
  );
  add(
    "timeline",
    "Estimated timeline",
    input.timeline ??
      "Confirm milestones and delivery dates during project planning.",
  );
  add(
    "contact",
    "Next steps",
    [input.contactEmail, input.bookingUrl].filter(Boolean).join("\n") ||
      "Contact " + agencyName + " to discuss this proposal.",
  );
  if (input.template) {
    const deliverables: Record<SalesTemplate, string[]> = {
      "Website redesign": [
        "Review the audit with the team",
        "Agree a design direction and page list",
        "Build and check the approved pages",
      ],
      "New website development": [
        "Confirm the audience and content inventory",
        "Approve the sitemap and working design",
        "Build, test and hand over the website",
      ],
      "SEO services": [
        "Prioritize issues supported by the audit",
        "Agree a search visibility baseline",
        "Implement and verify the agreed changes",
      ],
      "Landing-page optimization": [
        "Confirm the landing-page goal",
        "Prototype the inquiry flow",
        "Measure completed inquiries with client approval",
      ],
      "Shopify optimization": [
        "Review the storefront and product journey",
        "Agree on theme and product-page changes",
        "Verify the approved changes before release",
      ],
      "WordPress maintenance": [
        "Confirm platform access and backup ownership",
        "Agree a maintenance window",
        "Document approved updates and restoration steps",
      ],
      "Business automation": [
        "Map the current business process",
        "Agree the data boundaries and handoffs",
        "Pilot the approved workflow and document ownership",
      ],
    };
    add(
      "deliverables",
      "Proposed deliverables",
      deliverables[input.template].map((x) => "• " + x).join("\n"),
    );
  }
  return {
    title:
      (input.template || "Website improvement") +
      " proposal for " +
      businessName,
    sections,
  };
}

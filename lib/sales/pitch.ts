import {
  makeOutreach,
  makeProposal,
  makeRedesign,
} from "../intelligence/generate";
import type {
  AuditResult,
  RedesignSpec,
  ProposalSection,
} from "../intelligence/types";
import type { SalesTemplate } from "./types";

export type PitchOptions = {
  template: SalesTemplate;
  price: number | null;
  timeline: string;
  currency: string;
};

export function pitchContent(
  options: PitchOptions,
  business: { name: string; industry?: string; location?: string },
  brand: { name: string; contact_email?: string; booking_url?: string },
  audit: AuditResult | null,
  concept?: RedesignSpec,
) {
  const { price, timeline, template, currency } = options;
  const name = business.name;
  const agency = brand.name || "Our agency";
  const nextStep =
    [brand.contact_email, brand.booking_url].filter(Boolean).join("\n") ||
    "Contact " + agency + " to discuss the next step.";
  let design: RedesignSpec | null = null;
  let sections: ProposalSection[];
  let message: string;
  if (audit) {
    const common = { audit, businessName: name, agencyName: agency };
    design =
      concept ??
      makeRedesign({
        ...common,
        industry: business.industry,
        location: business.location,
        brandColor: audit.raw.brandColor,
      });
    sections = makeProposal({
      ...common,
      redesign: design,
      template,
      bookingUrl: brand.booking_url,
      contactEmail: brand.contact_email,
    }).sections;
    message = makeOutreach({
      ...common,
      format: "Cold email",
      tone: "Professional",
      service: template,
    });
  } else {
    const focus = /salon|clinic|dent|barber/i.test(business.industry || "")
      ? "request an appointment"
      : /cafe|restaurant|coffee/i.test(business.industry || "")
        ? "plan a visit"
        : "request a quote";
    const parts = [
      [
        "introduction",
        "Project proposal",
        agency + " proposes a dedicated website for " + name + ".",
      ],
      [
        "scope",
        "Proposed project scope",
        "Agree on the services, audience and contact details. Build a mobile-friendly site where customers can explore " +
          name +
          " and " +
          focus +
          ".",
      ],
      [
        "design",
        "Homepage concept",
        "Start with the main service and a clear way to " +
          focus +
          ". Follow with service details, answers to common questions and the team’s preferred contact options.",
      ],
      [
        "deliverables",
        "Proposed deliverables",
        "• Confirm content and navigation with your team\n• Design a responsive homepage and inquiry flow\n• Test on phones and desktops before handover",
      ],
      [
        "pricing",
        "Project investment",
        "Pricing to be agreed after scope review.",
      ],
      [
        "timeline",
        "Estimated timeline",
        "Confirm milestones and delivery dates during project planning.",
      ],
      ["contact", "Next steps", nextStep],
    ];
    sections = parts.map(([key, title, body]) => ({
      key,
      title,
      body,
      enabled: true,
    }));
    message = [
      "Hello " + name + " team,",
      "Where do you currently direct customers who want to " +
        focus +
        "? I have a homepage idea that brings your services and contact options together. Would you like to see it?",
      agency,
    ].join("\n\n");
  }
  // Prices and dates are editable proposal fields. Avoid stale copies in section text.
  for (const part of sections) {
    if (part.key === "pricing" && price != null)
      part.body = "Estimated investment for the proposed scope.";
    if (part.key === "timeline" && timeline)
      part.body = "Estimated delivery after scope approval.";
  }
  return {
    design,
    message,
    parts: sections,
    doc: {
      title: template + " proposal for " + name,
      price,
      timeline,
      currency,
    },
  };
}

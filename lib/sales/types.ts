export interface ServicePackage {
  name: string;
  scope: string;
  price: number;
}
export interface SalesTerms {
  enabled: boolean;
  terms: string;
  packages: ServicePackage[];
  depositUrl: string | null;
}
export interface OfferView {
  revision: string;
  decision: "accepted" | "declined" | null;
  packageName: string | null;
  depositUrl: string | null;
  offer: {
    title: string;
    currency: string;
    price: number | null;
    timeline: string | null;
    packages: ServicePackage[];
    terms: string;
    sections: { key: string; title: string; body: string }[];
  };
}
export const templates = [
  "Website redesign",
  "New website development",
  "SEO services",
  "Landing-page optimization",
  "Shopify optimization",
  "WordPress maintenance",
  "Business automation",
] as const;
export type SalesTemplate = (typeof templates)[number];
export const outreachFormats = [
  "Cold email introduction",
  "Follow-up email",
  "LinkedIn message",
  "Sales call talking points",
  "Meeting introduction",
  "Proposal follow-up",
  "RFP response outline",
  "Website redesign pitch",
  "SEO service pitch",
  "PPC landing page pitch",
] as const;

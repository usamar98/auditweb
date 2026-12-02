export type Category =
  | "SEO"
  | "Conversion"
  | "Accessibility"
  | "Performance"
  | "Security";
export type Confidence = "high" | "medium" | "low";
export interface Finding {
  id: string;
  title: string;
  category: Category;
  severity: "high" | "medium" | "low";
  evidence: string;
  pageUrl: string;
  explanation: string;
  recommendation: string;
  service: string;
  confidence: Confidence;
  source: "observed";
}
export interface PerformanceSnapshot {
  score: number | null;
  lcpMs: number | null;
  cls: number | null;
  inpMs: number | null;
  opportunities: string[];
}
export interface RenderedObservation {
  width: number;
  horizontalOverflow: boolean;
  visiblePrimaryAction: boolean;
}
export interface AuditRaw {
  brandColor?: string;
  servicePageCount?: number;
  localBusinessMarkup?: boolean;
  title: string;
  description: string;
  canonical: string;
  openGraph: boolean;
  structuredData: boolean;
  pageRobots: string;
  headings: { level: number; text: string }[];
  images: { total: number; missingAlt: number };
  sampledImages?: { url: string; declaredBytes: number }[];
  htmlBytes?: number;
  forms: { total: number; unlabeledFields: number; requiredFields: number };
  links: {
    internal: number;
    phone: boolean;
    email: boolean;
    booking: boolean;
    quote: boolean;
    actions: number;
    navigation: boolean;
  };
  technologyEvidence: { name: string; evidence: string; confidence?: Confidence }[];
  trustContent: boolean;
  mixedContent: number;
  viewport: boolean;
  robots: string;
  sitemap: string;
  checkedLinks: { url: string; status: number }[];
  performance: {
    mobile: PerformanceSnapshot | null;
    desktop: PerformanceSnapshot | null;
  };
  rendered: RenderedObservation | null;
}
export interface ScoreFactor {
  name: string;
  points: number;
  max: number;
  reason: string;
}
export interface Score {
  total: number;
  label: string;
  version: string;
  factors: ScoreFactor[];
}
export interface Recommendations {
  source: "rules" | "AI inference";
  summary: string;
  opportunities: { findingId: string; impact: string; action: string }[];
  outreach: string;
  promptVersion: string;
}
export interface AuditResult {
  version: string;
  url: string;
  observedAt: string;
  raw: AuditRaw;
  findings: Finding[];
  technologies: AuditRaw["technologyEvidence"];
  advertising: {
    status:
      | "Confirmed advertising activity"
      | "Advertising technology detected"
      | "Advertising activity unknown";
    source: string;
    observedAt: string;
    confidence: Confidence;
  };
  score: Score;
  recommendations: Recommendations;
  usage: { provider: string; operation: string; units: number }[];
  limitations: string[];
}
export interface RedesignSpec {
  industry: string;
  headline: string;
  description: string;
  cta: string;
  services: string[];
  benefits: string[];
  contact: string;
  color: string;
  font: string;
  layout: string;
}
export interface ProposalSection {
  key: string;
  title: string;
  body: string;
  enabled: boolean;
}

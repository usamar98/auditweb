import type { PurchaseIntent } from "./offer-selection";

export interface ProspectSignals {
  technology: string[];
  category: string[];
  service: string[];
  advertising: string | null;
  advertisingObservedAt?: string|null;
  performance: number | null;
}
export interface Workspace {
  id: string;
  name: string;
  email: string;
  plan: string;
  onboarded: boolean;
  userId: string;
  purchaseIntent?: PurchaseIntent;
  preferences?: Preferences;
}
export interface BillingAccess {
  lifetime: boolean;
  subscriptionStatus: string;
  hasSubscription: boolean;
  hasCustomer: boolean;
}
export interface Prospect {
  id: string;
  name: string;
  url: string | null;
  industry?: string;
  location?: string;
  status: string;
  tags?: string[];
  notes?: string;
  contact?: string;
  score?: number | null;
  analyzed_at?: string;
  follow_up_at?: string | null;
  updated_at?: string;
  created_at: string;
  business_id?: string;
}
export interface Finding {
  id?: string;
  title: string;
  category: string;
  severity: string;
  evidence: string;
  page_url?: string;
  pageUrl?: string;
  explanation?: string;
  recommendation?: string;
  service?: string;
  confidence?: string;
}
export interface Score {
  total?: number;
  score?: number;
  classification?: string;
  version?: string;
  breakdown?: Record<string, unknown>;
}
export interface Audit {
  id: string;
  url: string;
  prospect_id: string;
  status: string;
  created_at: string;
  completed_at?: string;
  error?: string;
  progress?: number;
  score?: number;
  screenshot_url?: string;
  summary?: string;
}
export interface Concept {
  headline?: string;
  description?: string;
  cta?: string;
  services?: Array<string | { title: string; description?: string }>;
  benefits?: string[];
  color?: string;
  font?: string;
  layout?: string;
  industry?: string;
  contact?: string;
}
export interface Redesign {
  id: string;
  audit_id: string;
  title?: string;
  content?: Concept;
  created_at: string;
}
export interface Proposal {
  sent_at?:string|null;
  id: string;
  audit_id: string | null;
  redesign_id?: string | null;
  prospect_id?: string;
  title: string;
  status: string;
  price?: number | null;
  currency?: string;
  timeline?: string;
  created_at: string;
  updated_at?: string;
}
export interface Section {
  id?: string;
  title: string;
  body: string;
  enabled: boolean;
  position?: number;
  key?: string;
}
export interface Branding {
  name?: string;
  contact_email?: string;
  website?: string;
  booking_url?: string;
  logo_url?: string;
  color?: string;
  currency?: string;
}
export interface Engagement {
  id: string;
  event: string;
  created_at: string;
  proposal_id?: string;
  section?: string;
}
export interface Monitor {
  id: string;
  prospect_id: string;
  interval_days: number;
  next_check_at?: string;
  active?: boolean;
}
export interface Activity {
  id: string;
  action?: string;
  message?: string;
  title?: string;
  created_at: string;
}
export interface Preferences {
  workspaceType?: "agency" | "solo";
  agencyName?: string;
  website?: string;
  services?: string[];
  industries?: string[];
  countries?: string[];
  cities?: string[];
  averageProjectValue?: number;
  customerType?: string;
  notifyEngagement?: boolean;
  notifyEngagementEmail?: boolean;
}
export interface State {
  workspace: Workspace;
  billing: BillingAccess;
  metrics: Record<string, number>;
  prospects: Prospect[];
  dueFollowUps?: {id:string;name:string;status:string;follow_up_at:string}[];
  audits: Audit[];
  proposals: Proposal[];
  redesigns: Redesign[];
  monitoring: Monitor[];
  events: Engagement[];
  activity: Activity[];
  notifications: Activity[];
  branding: Branding | null;
  evidence?: Array<{
    id: string;
    prospect_id: string;
    source: string;
    evidence: string;
    observed_at: string;
    confidence: string;
    confirmed: boolean;
  }>;
  notes?: Array<{
    id: string;
    prospect_id: string;
    body: string;
    created_at: string;
  }>;
  credits: { allowance: number; extra: number; period: string };
  preferences: Preferences;
}
export interface AuditDetail {
  audit: Audit;
  findings: Finding[];
  score?: Score;
  recommendations?: Record<string, unknown>;
  screenshot?: string;
  technologies?: Array<{ name: string }>;
  advertising?: Array<{ status: string; source?: string }>;
}
export interface ProposalDetail {
  proposal: Proposal;
  sections: Section[];
  branding?: Branding;
  redesign?: Redesign;
  findings?: Finding[];
  screenshot?: string;
  events?: Engagement[];
  attribution?: boolean;
}

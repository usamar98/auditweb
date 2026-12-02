import { formatOfferPrice } from "./pricing";

export const publicPages: Record<
  string,
  { title: string; description: string }
> = {
  pricing: {
    title: "One workspace. Two ways in",
    description:
      `Get the complete agency workspace for ${formatOfferPrice("lifetime")} once through December 16, 2026, or ${formatOfferPrice("monthly")} per month from December 17. Both include 60 prospect sales packages each month.`,
  },
  features: {
    title: "Evidence for every pitch",
    description:
      "Discover businesses, review their websites and turn observable problems into services your agency can deliver.",
  },
  "how-it-works": {
    title: "From discovery to a client proposal",
    description:
      "Bring a prospect, examine the evidence and show the business what a better customer journey could look like.",
  },
  examples: {
    title: "Sample opportunity reports",
    description:
      "Explore fictional home-service businesses in Austin. Each sample illustrates an audit, redesign concept and proposal.",
  },
  tools: {
    title: "Free tools for your next pitch",
    description:
      "Inspect a website, explore a redesign opportunity or model a conversion scenario before you create a workspace.",
  },
  contact: {
    title: "Contact PitchAudit",
    description:
      "Send a question about your workspace, billing or a website report.",
  },
  privacy: {
    title: "Privacy policy",
    description:
      "How PitchAudit handles account, prospect and proposal information.",
  },
  terms: {
    title: "Terms of service",
    description:
      "Conditions for using the PitchAudit platform and its generated materials.",
  },
  "refund-policy": {
    title: "Refund policy",
    description: "How to request a review of a PitchAudit charge.",
  },
};
export const policies: Record<string, string[][]> = {
  privacy: [
    [
      "Account and workspace data",
      "We store the account email, agency preferences, prospect records, analysis results and proposals you add. Workspace members can access records assigned to their workspace.",
    ],
    [
      "Public websites and service providers",
      "An audit sends the submitted public URL to the analysis worker and to enabled measurement providers. When AI interpretation is enabled, the provider receives a bounded set of observations. Payments are processed through Stripe.",
    ],
    [
      "Shared proposals",
      "Anyone who receives an active share link can read the published proposal. Owners can revoke links. Anonymous engagement events can include the section selected and whether a contact action was opened.",
    ],
    [
      "Optional analytics",
      "Optional campaign attribution and the organizer’s traffic tracker require permission in this browser. You can change the setting in the footer when tracking is configured.",
    ],
    [
      "Access and deletion",
      "You can update your profile and delete your account from workspace settings. Use the contact form for privacy and billing-record questions.",
    ],
  ],
  terms: [
    [
      "Using your workspace",
      "Use the service for lawful business research and proposals. You are responsible for the URLs, material and contacts you submit and the permissions needed to use them.",
    ],
    [
      "Automated observations",
      "Measurements describe what the worker could observe at the time of the scan. Review generated copy, pricing, scope and illustrative redesigns before sharing them with a prospect.",
    ],
    [
      "Outreach and sharing",
      "Choose recipients and review applicable consent and marketing requirements. Treat a proposal share URL as confidential and revoke it when access is no longer needed.",
    ],
    [
      "Plans and billing",
      `Lifetime access costs ${formatOfferPrice("lifetime")} once and stays active after the offer closes. Monthly access costs ${formatOfferPrice("monthly")} per month and renews until canceled through the billing portal. Your checkout shows the term and price before payment.`,
    ],
  ],
  "refund-policy": [
    [
      "Requesting a review",
      "Contact us with your account email, charge date, amount and reason for the request. Include the Stripe invoice number if available. Keep card details out of the message.",
    ],
    [
      "Duplicate or incorrect charges",
      "We review the payment record and usage history before responding. Approved refunds are processed through the original payment provider.",
    ],
    [
      "Cancellations",
      "Use the billing portal to manage renewal. A cancellation request and a refund request are reviewed separately. Statutory consumer rights continue to apply.",
    ],
  ],
};

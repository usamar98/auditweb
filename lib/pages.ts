import { formatOfferPrice } from "./pricing";

export const publicPages: Record<
  string,
  { title: string; description: string }
> = {
  pricing: {
    title: "SiteToPitch pricing",
    description:
      "Compare the free workspace with paid agency access. See pricing, monthly prospect limits, proposal branding and PDF export options.",
  },
  features: {
    title: "Website audit and proposal software for agencies",
    description:
      "Explore prospect discovery, website audits, editable redesign concepts and proposal sharing. See how each feature fits into an agency’s sales process.",
  },
  "how-it-works": {
    title: "How to turn a website audit into a redesign proposal",
    description:
      "Follow a prospect from the first website review to a shareable proposal. Learn what to check, how to explain each finding and where a redesign concept fits.",
  },
  examples: {
    title: "Website audit and redesign proposal examples",
    description:
      "Explore fictional Austin service businesses and a worked roofing proposal. See how a website finding becomes a recommended change and a scope of work.",
  },
  tools: {
    title: "Free website audit and proposal planning tools",
    description:
      "Audit a public URL, grade a landing page, check a redesign opportunity or estimate the revenue impact of a conversion change with four free agency tools.",
  },
  contact: {
    title: "Contact SiteToPitch",
    description:
      "Contact SiteToPitch about your agency workspace, a billing question or a website audit report. Include the relevant details in the support form.",
  },
  privacy: {
    title: "Privacy policy",
    description:
      "Learn how SiteToPitch handles agency account data, website audit results, shared proposals and optional analytics, and how to request access or deletion.",
  },
  terms: {
    title: "Terms of service",
    description:
      "Read the SiteToPitch terms for agency workspaces, automated website observations, sharing proposals, billing and use of generated materials.",
  },
  "refund-policy": {
    title: "Refund policy",
    description:
      "See how to request a review of a SiteToPitch charge, what information to include and how refunds and subscription cancellations are handled.",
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

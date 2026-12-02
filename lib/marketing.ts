export const toolsList = [
  {
    slug: "website-audit",
    title: "Free website audit",
    short: "Website audit",
    description:
      "Inspect a public page for measurable SEO, accessibility and conversion signals.",
  },
  {
    slug: "landing-page-grader",
    title: "Landing page grader",
    short: "Landing page grader",
    description:
      "Check whether visitors can find a clear next step on a campaign landing page.",
  },
  {
    slug: "website-redesign-checker",
    title: "Website redesign checker",
    short: "Redesign checker",
    description:
      "Look for observable problems that could justify a redesign conversation.",
  },
  {
    slug: "website-roi-calculator",
    title: "Website ROI calculator",
    short: "ROI calculator",
    description:
      "Model how a change in conversion rate could affect leads and gross revenue.",
  },
];
export const cases = [
  {
    slug: "website-audit-software-for-agencies",
    name: "Website audits for agencies",
    industry: "Digital agencies",
    intro:
      "Turn a website review into a short, evidence-led service recommendation.",
    detail:
      "Start with one service page. Review its heading structure, metadata, contact path and mobile measurements. Group related observations into a single project that an agency can deliver.",
    outcome: "A prioritized audit and an itemized scope for the client.",
  },
  {
    slug: "client-acquisition-for-web-designers",
    name: "Client acquisition for web designers",
    industry: "Web designers",
    intro:
      "Show a prospect how their next website could serve customers better.",
    detail:
      "Find an observable friction point in the current design, then pair the existing page with an editable concept. Keep the conversation focused on the customer journey from first visit to inquiry.",
    outcome: "A before-and-after design proposal with a clear next step.",
  },
  {
    slug: "sales-proposals-for-seo-agencies",
    name: "Sales proposals for SEO agencies",
    industry: "SEO agencies",
    intro: "Build an SEO proposal around the prospect’s own pages.",
    detail:
      "Use missing or duplicated metadata, unclear headings and crawl indicators to explain your scope. Keep technical observations separate from expectations about future rankings.",
    outcome: "A shareable proposal that connects each service to evidence.",
  },
  {
    slug: "landing-page-audits-for-ppc-agencies",
    name: "Landing page audits for PPC agencies",
    industry: "PPC agencies",
    intro: "Evaluate the experience that follows a paid click.",
    detail:
      "Compare an advertiser’s supplied campaign copy with the landing page promise. Check the action visitors are asked to take. Identify tracking technology separately from confirmed advertising activity.",
    outcome: "A landing page test plan grounded in observed friction.",
  },
  {
    slug: "roofing-website-opportunity-analysis",
    name: "Roofing website opportunity analysis",
    industry: "Roofing",
    intro:
      "Find friction between a homeowner’s first visit and a roofing estimate.",
    detail:
      "Review the roof repair page on a phone. Check whether the service area, estimate form and telephone link are easy to find, then build a concept that brings those details together.",
    outcome: "An estimate-focused redesign scope ready for discussion.",
  },
  {
    slug: "hvac-website-opportunity-analysis",
    name: "HVAC website opportunity analysis",
    industry: "HVAC",
    intro:
      "Review how customers request time-sensitive heating and cooling service.",
    detail:
      "Follow the path from a system repair page to scheduling. Distinguish emergency phone access from maintenance booking and show where clearer choices would help.",
    outcome: "A service-specific contact and booking proposal.",
  },
  {
    slug: "wordpress-agency-client-acquisition",
    name: "WordPress agency client acquisition",
    industry: "WordPress agencies",
    intro:
      "Identify WordPress projects that match the work your agency delivers.",
    detail:
      "Use observable platform indicators and measured performance data to identify candidates for template improvements. Confirm the client’s publishing workflow before quoting development.",
    outcome: "A scoped WordPress improvement plan tied to measured findings.",
  },
];
// Map pins illustrate the fictional reports in different parts of central Austin.
export const examples = [
  {
    name: "Lone Star Roofing",
    industry: "Roofing",
    city: "Austin, TX",
    score: 92,
    type: "Website redesign",
    icon: "roof",
    color: "sand",
    issue: "No mobile quote CTA",
    evidence:
      "The sample service page has no estimate link in its first screen on a phone.",
    service:
      "Place a prominent estimate action alongside the service headline.",
    latitude: 30.2716,
    longitude: -97.7434,
  },
  {
    name: "ClearFlow Plumbing",
    industry: "Plumbing",
    city: "Austin, TX",
    score: 87,
    type: "Conversion optimization",
    icon: "pipes",
    color: "blue",
    issue: "Contact form friction",
    evidence:
      "The sample contact form requires eight inputs before a visitor can request service.",
    service: "Reduce the first step to contact details and the service needed.",
    latitude: 30.2806,
    longitude: -97.7591,
  },
  {
    name: "Hill Country HVAC",
    industry: "HVAC",
    city: "Austin, TX",
    score: 84,
    type: "Local SEO",
    icon: "air",
    color: "purple",
    issue: "Missing page descriptions",
    evidence:
      "The sample cooling service page has no meta description for its local service offering.",
    service:
      "Write distinct titles and descriptions for heating and cooling service pages.",
    latitude: 30.2848,
    longitude: -97.7247,
  },
  {
    name: "Oakline Landscaping",
    industry: "Landscaping",
    city: "Austin, TX",
    score: 78,
    type: "Website redesign",
    icon: "leaf",
    color: "mint",
    issue: "Service inquiry path",
    evidence:
      "The sample gallery ends without a route to request a landscaping consultation.",
    service: "Connect gallery projects to a consultation request.",
    latitude: 30.26,
    longitude: -97.7635,
  },
  {
    name: "Capital City Cleaners",
    industry: "Cleaning",
    city: "Austin, TX",
    score: 71,
    type: "Conversion optimization",
    icon: "clean",
    color: "rose",
    issue: "Booking link visibility",
    evidence: "The sample booking link appears only in the footer.",
    service: "Add a booking action to the navigation and service pages.",
    latitude: 30.2503,
    longitude: -97.7464,
  },
];
export type Sample = (typeof examples)[number];

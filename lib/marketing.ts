export const toolsList = [
  {
    slug: "website-audit",
    guide: {
      question: "What does a free website audit show?",
      answer:
        "Enter a public page URL to see its title, heading count and number of internal links. The limited report includes up to three findings with page evidence and a suggested improvement.",
      example:
        "If a service page has a generic title, read the heading and service copy alongside it. Propose a title that names the actual service and show the owner where it will appear.",
      link: ["Build a proposal from an audit", "/how-it-works"],
    },
    title: "Free website audit",
    short: "Website audit",
    description:
      "Enter a public URL to check page headings, metadata, accessibility signals and contact paths. Review the findings before recommending work to a prospect.",
  },
  {
    slug: "landing-page-grader",
    guide: {
      question: "How do you read a landing page grade?",
      answer:
        "The grader reports action links, forms and mobile performance when measured. It selects up to three findings about conversion or performance. Read these alongside the action the campaign asks a visitor to take.",
      example:
        "If the ad asks people to book an appointment, open the landing page on a phone and try to book. A detected form tells you one exists. Completing the path shows whether it leads to the promised appointment.",
      link: [
        "Review a paid landing page with a client",
        "/use-cases/landing-page-audits-for-ppc-agencies",
      ],
    },
    title: "Landing page grader",
    short: "Landing page grader",
    description:
      "Review a campaign landing page for calls to action, forms and contact links. Use the findings to decide which steps in the visitor journey need a closer look.",
  },
  {
    slug: "website-redesign-checker",
    guide: {
      question: "Which findings can justify a website redesign?",
      answer:
        "The checker reports whether the page declares a mobile viewport, how many images lack alt text and how many form fields lack labels. It also selects up to three accessibility, conversion or performance findings.",
      example:
        "If a quote form has unlabeled fields, inspect them in context. A focused proposal could cover visible labels and a mobile form test. Quote that repair on its own if the rest of the page already serves the customer.",
      link: ["See a scoped redesign proposal", "/examples#roofing-proposal"],
    },
    title: "Website redesign checker",
    short: "Redesign checker",
    description:
      "Check a prospect’s public website for evidence to discuss in a redesign proposal, from unclear headings to a hard-to-find contact path.",
  },
  {
    slug: "website-roi-calculator",
    guide: {
      question: "How is additional website revenue estimated?",
      answer:
        "Divide ad spend by cost per click to estimate traffic. Multiply that traffic by the change in conversion rate to estimate additional leads. Multiply those leads by the close rate and average customer value to estimate additional gross revenue.",
      example:
        "For example, $3,000 of monthly spend at $5 per click buys 600 clicks. At 2% conversion, that means 12 leads. At 3%, it means 18. Six additional leads at a 25% close rate and $1,000 per customer represent $1,500 in modeled monthly gross revenue.",
      link: ["Use audit evidence to scope the work", "/how-it-works"],
    },
    title: "Website ROI calculator",
    short: "ROI calculator",
    description:
      "Enter ad spend, cost per click and conversion rates to model how a website change could affect monthly leads, customers and gross revenue.",
  },
];
export const cases = [
  {
    slug: "website-audit-software-for-agencies",
    name: "Website audits for agencies",
    industry: "Digital agencies",
    intro:
      "Review a prospect’s service page, prioritize the findings and turn a website audit into an itemized scope your agency can quote.",
    detail:
      "Start with one service page. Review its heading structure, metadata, contact path and mobile measurements. Group related observations into a single project that an agency can deliver.",
    outcome: "A prioritized audit and an itemized scope for the client.",
    example: {
      heading: "When the audit finds a long inquiry form",
      scope:
        "The fictional ClearFlow Plumbing report shows eight required inputs. Before quoting a new form, ask the dispatcher which details they need to make the first call and which can wait until the booking.",
      review:
        "Show a shorter first step, list the fields that move to follow-up and agree on a test submission the dispatcher will recognize.",
      link: ["Browse the sample audit reports", "/examples"],
    },
  },
  {
    slug: "client-acquisition-for-web-designers",
    name: "Client acquisition for web designers",
    industry: "Web designers",
    intro:
      "Show a prospect where a visitor gets stuck. Pair an observation from their current website with a redesign concept and a specific next step.",
    detail:
      "Find an observable friction point in the current design, then pair the existing page with an editable concept. Keep the conversation focused on the customer journey from first visit to inquiry.",
    outcome: "A before-and-after design proposal with a clear next step.",
    example: {
      heading: "When the portfolio ends before the inquiry starts",
      scope:
        "In the fictional Oakline Landscaping gallery, a visitor reaches the final project photo with no route to book a consultation. Sketch the end of that page with a consultation link beside the completed garden.",
      review:
        "Show both versions on a phone. Ask the prospect to choose where the inquiry should go, then quote the gallery change and its destination.",
      link: ["Compare sample redesign concepts", "/design"],
    },
  },
  {
    slug: "sales-proposals-for-seo-agencies",
    name: "Sales proposals for SEO agencies",
    industry: "SEO agencies",
    intro:
      "Use a prospect’s page titles, headings and crawl signals to explain the SEO work you recommend and show how the client can verify the changes.",
    detail:
      "Use missing or duplicated metadata, unclear headings and crawl indicators to explain your scope. Keep technical observations separate from expectations about future rankings.",
    outcome: "A shareable proposal that connects each service to evidence.",
    example: {
      heading: "How to scope missing service-page descriptions",
      scope:
        "The fictional Hill Country HVAC cooling page lacks a meta description. Review the heating and cooling pages separately. Quote a rewrite for each page that needs one, using the services and locations the owner confirms.",
      review:
        "Deliver a list of URLs, proposed descriptions and approval status. Check the published HTML for each approved change.",
      link: [
        "Check a service page with the free audit",
        "/tools/website-audit",
      ],
    },
  },
  {
    slug: "landing-page-audits-for-ppc-agencies",
    name: "Landing page audits for PPC agencies",
    industry: "PPC agencies",
    intro:
      "Follow the path from an ad to its landing page. Review message match, the primary action and form friction before proposing a PPC landing page test.",
    detail:
      "Compare an advertiser’s supplied campaign copy with the landing page promise. Check the action visitors are asked to take. Identify tracking technology separately from confirmed advertising activity.",
    outcome: "A landing page test plan grounded in observed friction.",
    example: {
      heading: "When an appointment ad opens a general contact page",
      scope:
        "Suppose an ad offers a consultation and the destination page says only “Contact us.” Ask the advertiser for the current ad and URL, then compare its promise with the landing-page heading, button and form.",
      review:
        "Propose one test that uses the same consultation wording in the heading and button. Agree with the advertiser on how to count completed requests before launching.",
      link: [
        "Inspect the destination with the landing page grader",
        "/tools/landing-page-grader",
      ],
    },
  },
  {
    slug: "roofing-website-opportunity-analysis",
    name: "Roofing website opportunity analysis",
    industry: "Roofing",
    intro:
      "Review how homeowners move from a roof repair page to an estimate request. Build a roofing website proposal around service coverage, phone links and quote forms.",
    detail:
      "Review the roof repair page on a phone. Check whether the service area, estimate form and telephone link are easy to find, then build a concept that brings those details together.",
    outcome: "An estimate-focused redesign scope ready for discussion.",
    example: {
      heading: "How to pitch a mobile estimate link",
      scope:
        "In the fictional Lone Star Roofing audit, the first screen on a phone has no estimate link. Pair that screen with a concept that places the estimate action next to the service headline.",
      review:
        "Confirm the estimate form and recipient with the roofer. Ask the owner to follow the new link on a phone and verify a test inquiry reaches the right person.",
      link: ["Read the roofing proposal example", "/examples#roofing-proposal"],
    },
  },
  {
    slug: "hvac-website-opportunity-analysis",
    name: "HVAC website opportunity analysis",
    industry: "HVAC",
    intro:
      "Trace an HVAC customer’s path from a heating or cooling repair page to a booking. Separate emergency calls from routine maintenance requests in the proposal.",
    detail:
      "Follow the path from a system repair page to scheduling. Distinguish emergency phone access from maintenance booking and show where clearer choices would help.",
    outcome: "A service-specific contact and booking proposal.",
    example: {
      heading: "How to separate emergency calls from maintenance bookings",
      scope:
        "Suppose a cooling repair page sends every visitor to the same general form. Ask the contractor which calls they handle after hours and which services customers can schedule in advance.",
      review:
        "Show the phone action for urgent repairs and a booking action for routine maintenance. Have staff check the destination and stated hours for each path.",
      link: [
        "Check a service page for redesign opportunities",
        "/tools/website-redesign-checker",
      ],
    },
  },
  {
    slug: "wordpress-agency-client-acquisition",
    name: "WordPress agency client acquisition",
    industry: "WordPress agencies",
    intro:
      "Review WordPress platform signals and measured page performance. Qualify prospects for template work and confirm their publishing needs before quoting.",
    detail:
      "Use observable platform indicators and measured performance data to identify candidates for template improvements. Confirm the client’s publishing workflow before quoting development.",
    outcome: "A scoped WordPress improvement plan tied to measured findings.",
    example: {
      heading: "How to scope a change across WordPress service pages",
      scope:
        "Suppose the contact link is hard to find on several service pages. Ask the owner to confirm that the pages share a WordPress template and identify any pages that use a separate layout.",
      review:
        "Quote one template change, name the pages covered and test a representative page on mobile. Ask the editor to update a service detail in their usual publishing workflow before sign-off.",
      link: ["Review the audit-to-proposal guide", "/how-it-works"],
    },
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

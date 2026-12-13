# Product and integration status

The [client acquisition release](ACQUISITION-RELEASE.md) extends the workflows below with Active Buyer Radar, sourced contact research, competitor reports, recorded pitches, client acceptance and batch generation. It includes the feature inventory, activation steps and limits.

The product serves agencies researching US home-service businesses. Customers can expand their own prospect lists to other industries and locations. A sales package groups one audit with its concept and proposal. A score ranks observed opportunities. Its points and service-fit factors are visible to the agency.

## Plans and allowances

| Access | Price and availability | Included by default |
| --- | --- | --- |
| Free workspace | Free signup | Three prospects and one limited audit. Use that audit to make an editable concept, draft outreach and publish a SiteToPitch-branded proposal. |
| Lifetime | USD $199 once, through December 16, 2026, Pakistan time | Ongoing agency access with 60 sales packages per month. The purchase window closes at midnight as December 17 begins. |
| Monthly | USD $199 per month, starting December 17, 2026, Pakistan time | The same agency features and 60 packages per month while subscribed. Customers manage renewal in the billing portal. |

Both paid offers also include bulk audits, branded proposals, PDF export, detailed engagement history and scheduled monitoring. The default paid limits are 20,000 saved prospects, 50 monitored sites and 150 licensed directory searches per month when that provider is enabled. The billing page shows the workspace’s actual balance, usage and purchase status. Historical subscriptions retain their applicable terms.

## Finding and qualifying prospects

| Feature | What an agency can do |
| --- | --- |
| Prospect intake | Enter a business or website, paste multiple URLs, or import up to 500 CSV rows at a time. Keep business names, websites, contacts, industries and locations. Repeated URLs are deduplicated. Export user-imported records to CSV. |
| Directory search | Choose a niche, city and country. Select **No radius** to search within the city without a distance cutoff, or choose a radius of 5–50 km from the city centre. Up to 30 matches include their sources and observed web presence. Save businesses with a website, a social profile, or no website listed. Weekly watches use a fixed radius. |
| Pipeline | Switch between a searchable table and a nine-stage board. Update stages, tags and notes, review prospect history, and filter by service opportunity, technology, advertising signals or measured mobile performance. |
| Website audits | Queue an individual website or a paid batch of up to 60 prospects. Review SEO metadata, headings, crawl signals, contact and booking paths, calls to action, forms, accessibility indicators, page weight, sampled links, technology signals, HTTPS and mixed content. View available mobile captures and mobile/desktop performance measurements. |
| Opportunity scoring | Inspect the factors behind a score out of 100, each finding’s evidence, severity and confidence, and its recommended service. Agency service preferences affect the ranking. Rules generate recommendations by default. An optional AI provider can prioritize observed findings. |
| Ad Opportunities | Pick a niche and country, then enter a city such as Austin, TX, or a state such as Texas. The search finds sponsored placements on Google, Bing and Yahoo wherever the engine supports the selected area. Each business shows its platform links and available landing-page findings. Save the evidence to a prospect or review another ad manually. |

## Building and following up on a pitch

| Feature | What an agency can do |
| --- | --- |
| Redesign studio | Generate an editable homepage concept for roofing, HVAC, plumbing, construction, landscaping, cleaning, dental, restaurant, real-estate or professional-service prospects. Edit the headline, copy, services, benefits, call to action, colors, typography, layout and contact details. Compare the concept with the audit capture when available. |
| Proposal editor | Build a proposal from an audit and optional redesign. Edit the scope, section text, order, visibility, price and timeline. Include findings, a screenshot, recommendations, the design concept, an ROI scenario and contact or meeting links. Preview and duplicate drafts. |
| Publishing and branding | Publish a share link, replace it or revoke it. Paid workspaces can use agency branding and download a PDF. Branding settings include a logo, agency name, accent color, website, contact email, booking URL and proposal currency. |
| Outreach drafts | Create and edit cold introductions, follow-up emails, LinkedIn messages, redesign pitches, SEO pitches, PPC landing-page pitches and sales-call notes. Choose a professional, friendly, direct or consultative tone. The agency copies and sends the draft. |
| ROI modeling | Adjust ad spend, cost per click, current and proposed conversion rates, close rate and customer value. See estimated clicks, leads, additional customers and incremental gross revenue. |
| Proposal engagement | With visitor consent, record opens, views, sections the visitor explicitly marks as reviewed, meeting-link clicks and contact clicks. Review activity by proposal and enable in-app or optional email notifications for meeting and contact actions. |
| Website monitoring | Schedule repeat checks every 1–90 days, pause schedules and review change or failure notifications. Changes can include page metadata, technologies, contact paths, forms, mobile performance or findings. |

## Public site, accounts and administration

- **Public tools.** The free website audit, landing-page grader and redesign checker return a limited report for a submitted URL, with up to three findings and a 24-hour report link. The website ROI calculator runs immediately from the visitor’s assumptions.
- **Interactive examples.** Explore five illustrative businesses on a real Austin street map, switch to filterable cards and open a sample audit, redesign or proposal. Scroll through the four-step pitch walkthrough. The redesign card has Desktop/Mobile and Before/Concept controls. The Design Studio gallery also offers a side-by-side comparison slider.
- **Accounts and dashboard.** Sign up, confirm an email address, sign in, recover a password, configure agency services and target markets, manage preferences or delete an account. The owner’s dashboard shows prospect and audit counts, recommendations, proposals, engagement, credits, activity and notifications. Google sign-in is available with OAuth configured.
- **Billing and administration.** Customers can check out through Stripe, review usage and open the customer portal. The restricted operator console shows users, payments, refunds, subscriptions, worker jobs, provider usage, credit transactions and integration health. Operators can suspend or restore an account, adjust credits or plan limits, retry failed jobs and send workspace announcements.
- **Other public pages.** Feature and industry guides, FAQs, pricing, contact delivery, policies, light/dark themes and optional consent-based campaign attribution are included.

## Integration status

| Area | Implementation status | Operator action or boundary |
| --- | --- | --- |
| Marketing, sample reports, map, pricing and ROI | Fully functional | Public sample businesses are isolated from workspace data. ROI inputs are editable assumptions. |
| Supabase workspaces, Auth and private storage | Implemented | Configure the project, redirects, email and signing keys for each deployment. |
| Imports, pipeline, audit queue, findings and scoring | Fully functional with a database and runner | The bounded scan records only observable evidence. A public URL must permit access. |
| Redesigns and proposals | Implemented | Ten editable industry templates render structured content. Shared proposals use revocable links. Paid workspaces can export PDFs. |
| PageSpeed, optional AI interpretation | Implemented, awaiting credentials for live verification | Missing provider measurements are labeled. Rule-based recommendations remain available. |
| Stripe lifetime and monthly checkout, portal and webhooks | Implemented, awaiting merchant credentials | Signature verification and transaction behavior have automated tests. Complete real provider test-mode checkout before charging customers. |
| Local discovery | Implemented | Search by niche and city, inspect dated sources, shortlist businesses, revisit a won client’s niche, watch a market weekly, and accept website-review requests through an agency link. Overture Places and OpenStreetMap provide open-data coverage. Paid workspaces can use licensed DataForSEO when configured. |
| Proposal analytics and monitoring | Implemented | Engagement depends on visitor consent. Scheduled monitoring requires an active worker, paid entitlements and a cron trigger. A meeting-link click records interest in booking. |
| Google sign-in and transactional email | Implemented, awaiting provider configuration | Use a configured OAuth client and verified email sender. |
| Anonymous website tools | Implemented | Rate-limited asynchronous analysis shares the runner. Reports prioritize observations for the selected tool. |
| Sample opportunity explorer | Interactive public demonstration | Austin streets, water and parks use real geography. Business locations and findings are illustrative. An optional Google Maps browser key enables the Google basemap. |
| Ad-transparency archives | Google automated, other archives manual | For advertiser domains found in a city or statewide search, Google Ads Transparency Center supplies links to recent creatives shown in the selected country. The archive confirms country-level activity. Agencies can also submit links from other archives. |
| TrustMRR and official contest tracking | Account-owner configuration pending | The entrant must connect Stripe and supply the organizer-issued snippet. |

## Limits

The renderer replays bounded HTML and selected assets. JavaScript-heavy sites can look different from an interactive visit. A failed measurement remains unknown. The landing-page comparison measures keyword overlap in the audited title, headings and description. Generated concepts are illustrative, and operators should verify service claims and pricing before publishing.

The initial system focuses on owner-operated workspaces. Team invitations, collaborative roles beyond the ownership model, appointment-provider attendance confirmation and booked-revenue attribution are outside this release. Export uses standard PDF text fonts with limited character coverage.

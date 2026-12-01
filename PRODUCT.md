# Product and integration status

The product serves agencies researching US home-service businesses. Customers can expand their own prospect lists to other industries and locations. A sales package groups one audit with its concept and proposal. A score ranks observed opportunities. Its points and service-fit factors are visible to the agency.

| Area | Implementation status | Operator action or boundary |
| --- | --- | --- |
| Marketing, sample reports, map, pricing and ROI | Fully functional | Public sample businesses are isolated from workspace data. ROI inputs are editable assumptions. |
| Supabase workspaces, Auth and private storage | Implemented | Configure the project, redirects, email and signing keys for each deployment. |
| Imports, pipeline, audit queue, findings and scoring | Fully functional with a database and runner | The bounded scan records only observable evidence. A public URL must permit access. |
| Redesigns and proposals | Implemented | Ten editable industry templates render structured content. Shared proposals use revocable links. Paid workspaces can export PDFs. |
| PageSpeed, optional AI interpretation | Implemented, awaiting credentials for live verification | Missing provider measurements are labeled. Rule-based recommendations remain available. |
| Stripe lifetime and monthly checkout, portal and webhooks | Implemented, awaiting merchant credentials | Signature verification and transaction behavior have automated tests. Complete real provider test-mode checkout before charging customers. |
| Licensed discovery | Implemented, awaiting credentials and licensed terms | DataForSEO Business Listings supports eligible searches. CSV export includes user-imported records. |
| Proposal analytics and monitoring | Implemented | Engagement depends on visitor consent. Scheduled monitoring requires an active worker, paid entitlements and a cron trigger. A meeting-link click records interest in booking. |
| Google sign-in and transactional email | Implemented, awaiting provider configuration | Use a configured OAuth client and verified email sender. |
| Anonymous website tools | Implemented | Rate-limited asynchronous analysis shares the runner. Reports prioritize observations for the selected tool. |
| Sample opportunity explorer | Development and marketing demonstration | The map represents a fictional sample market and is labeled in the interface. |
| Third-party ad-transparency API feeds | Not yet implemented | Agencies can supply public ad evidence and compare supplied copy with measured page text. |
| TrustMRR and official contest tracking | Account-owner configuration pending | The entrant must connect Stripe and supply the organizer-issued snippet. |

## Limits

The renderer replays bounded HTML and selected assets. JavaScript-heavy sites can look different from an interactive visit. A failed measurement remains unknown. The landing-page comparison measures keyword overlap in the audited title, headings and description. Generated concepts are illustrative, and operators should verify service claims and pricing before publishing.

The initial system focuses on owner-operated workspaces. Team invitations, collaborative roles beyond the ownership model, appointment-provider attendance confirmation and booked-revenue attribution are outside this release. Export uses standard PDF text fonts with limited character coverage.

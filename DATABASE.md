# Database

PitchAudit targets PostgreSQL 17 on hosted Supabase. The initial migration provisions tables, indexes, RLS policies, service-only functions, a sign-up trigger, the plan catalog and a private media bucket. In a dedicated project, run `supabase link --project-ref YOUR_REF`, inspect `supabase db push --dry-run`, then apply `supabase db push`. The Next.js development server connects directly to hosted Auth, PostgreSQL and Storage. Stage migrations and take a database backup before a production upgrade.

## Ownership

Each Auth user owns one workspace. Creating an Auth user creates their profile, membership, subscription row, branding record and starter credit balance in one transaction. Membership policies consult the profile suspension state. Browser roles have read-only grants on their allowed tables and require workspace membership. Share-link hashes, webhook events, payments and queue leases have no direct browser grants. The service role performs mutations after the server validates the session and binds the workspace ID. Each write involving an existing record scopes its lookup to that workspace. Do not use the secret key in a browser or browser worker.

| Area | Records |
| --- | --- |
| Accounts | profiles, workspaces, workspace_members, agency_branding |
| Plans and payments | plans, subscriptions, payments, credit_balances, credit_transactions, webhook_events |
| Prospect pipeline | businesses, prospects, prospect_notes, business_evidence, activity_logs |
| Website intelligence | website_audits, audit_findings, technology_detections, advertisement_signals, opportunity_scores |
| Packages and proposals | redesign_projects, redesign_versions, proposals, proposal_sections, proposal_share_links, proposal_events, outreach_drafts |
| Operations | background_jobs, monitoring_targets, monitoring_events, api_usage, notifications, engagement_email_delivery, private.rate_limits, private.admin_logs |

## Queue and credits

A package reserves one audit credit and supports redesigns and proposals from the resulting evidence. The free starter allowance is one audit. Each lifetime purchase and eligible new monthly subscription grants 60 packages per UTC calendar month. The allowance refreshes on the first usage or balance check in a new month. Existing subscribers retain their prior allowance, and previously purchased credits carry forward. Audits use the plan allowance before purchased credits. PostgreSQL locks the balance while reserving a credit. An in-flight audit or completed audit under six hours old is reused for the same prospect and workspace. Anonymous audits use separate opaque tokens, daily quotas and limited scans. A daily cleanup removes anonymous audits older than one day.

Workers acquire a queue lease for eight minutes. Only the active lease can write results. Claimed jobs recover after expiration. A terminal failure after three attempts releases the original reservation. Unused credits from a previous allowance period expire. Monitoring has its own plan quota. Its scheduled checks do not debit a sales package.

Signed Stripe events are recorded and applied transactionally. Unique payment references independently protect against equivalent events with different IDs. Partial refunds reverse a proportional number of purchased credits, rounded upward, and consumed credits can leave a negative purchased-credit balance. Subscription IDs are associated through the billing customer created for the workspace. Paid eligibility requires an active or trialing subscription inside its verified validity period.

## Media and retention

Manual advertising evidence retains the source URL, note, observation date and confirmation status. User-supplied links alone leave the measured priority unchanged. A confirmed observation carries for 30 days when scoring new audits, with medium confidence. The current report and normalized score update together.

The private `pitchaudit-media` bucket stores browser screenshots and raster agency logos. Server-side storage operations limit uploaded file size to one MiB. Public proposal responses expose signed media links valid for ten minutes. Revoking a proposal invalidates its share token immediately. Previously issued signed media URLs remain valid until expiry. Workspace deletion cascades relational records and removes private storage objects first.

## Verification

Run `npm test`. The backend integration suite executes the actual migration against an embedded PostgreSQL runtime, with minimal local equivalents of the Supabase roles and managed Auth and Storage schemas. It exercises RLS, direct-write denial, reservation rollback, job retries, share links and payment replay. Hosted deployment also needs an Auth, Storage and Stripe test-mode smoke test. No hosted project is selected by the repository.

References include the [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Supabase SSR session guidance](https://supabase.com/docs/guides/auth/server-side/advanced-guide).

For the optional live staging journey, configure a dedicated hosted test project, deploy the app and start its worker. Set `PITCHAUDIT_TEST_PROJECT_URL` to the staging Supabase URL and a delivery domain under your control in `PITCHAUDIT_TEST_EMAIL_DOMAIN`. Run `node --env-file=.env.local --import tsx tests/integration/staging-backend.ts`. The script creates a unique user and confirms only its own generated test identity using the staging service key, then checks session validity, a real audit, redesign, proposal, sharing and revocation. It cleans up its generated user.


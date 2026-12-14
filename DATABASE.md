# Database

**For a new hosted Supabase project**, use the CLI steps below to install the schema and record its migration history. If you prefer the dashboard, download the [complete SQL Editor installer](supabase/install-fresh.sql). Choose one installation method. For a project that already has PitchAudit objects or users, follow [Existing projects](#existing-projects).

## Hosted prerequisites

- Use a dedicated hosted Supabase project with PostgreSQL 17, Auth, Storage and the Data API enabled for the `public` schema. Keep `private` outside the exposed schemas. The installer uses Supabase’s managed `auth.users`, `auth.uid()`, `storage.buckets`, `anon`, `authenticated` and `service_role`. Run it with the project’s database administration privileges.
- Apply the database setup before the first app signup. New Auth user inserts provision the workspace. Auth accounts created earlier need separate provisioning if the project is being adopted for PitchAudit.
- Connect the app with the project URL, publishable key and server-only Supabase secret under the variable names in the environment template. Set Auth’s Site URL and allowed application redirects for your environment. The hosted database installer runs independently of the web app, billing providers and audit worker. [Environment template](.env.example) · [Deployment guide](DEPLOYMENT.md)

## Install with the CLI

Run these commands from the repository root. Replace `YOUR_PROJECT_REF` with the project reference shown in your Supabase dashboard. Sign in with a Supabase account that can manage that project. Supply any requested database password at the CLI prompt. The pinned CLI uses `--remote` to target the linked database. This hosted workflow runs without a local database stack. [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-push)

```sh
npx supabase@3.5.0 login
npx supabase@3.5.0 link YOUR_PROJECT_REF
npx supabase@3.5.0 migration list --remote
npx supabase@3.5.0 db push --remote --dry-run
```

Confirm the displayed project reference and review the pending versions. A fresh project should show the files below in timestamp order. Apply them and check that the local and remote version columns match.

```sh
npx supabase@3.5.0 db push --remote
npx supabase@3.5.0 migration list --remote
```

### Migration order

| Version | What it installs |
| --- | --- |
| [20261201150035_pitchaudit.sql](supabase/migrations/20261201150035_pitchaudit.sql) | Workspace schema, plan catalog, Auth provisioning, row-level policies, private media bucket, queue/credit functions, proposals, monitoring, billing and admin operations |
| [20261201151852_advertising_evidence.sql](supabase/migrations/20261201151852_advertising_evidence.sql) | Source-linked advertising evidence, confirmation status and synchronized audit scoring |
| [20261201153141_engagement_email_delivery.sql](supabase/migrations/20261201153141_engagement_email_delivery.sql) | Private, deduplicated proposal engagement email delivery records |
| [20261201153944_checkout_reservations.sql](supabase/migrations/20261201153944_checkout_reservations.sql) | Checkout reservations and paid access policy for detailed engagement events |
| [20261201193117_lifetime_offer.sql](supabase/migrations/20261201193117_lifetime_offer.sql) | Offer windows, lifetime purchase/refund handling, current checkout reservations and effective paid entitlements |
| [20261202112710_discovery_review_intake.sql](supabase/migrations/20261202112710_discovery_review_intake.sql) | Agency review links, consent records and the inbound requests inbox |
| [20261202112754_discovery_markets.sql](supabase/migrations/20261202112754_discovery_markets.sql) | Discovery shortlist, saved markets, weekly checks and deduplicated matches |
| [20261202123849_discovery_radius.sql](supabase/migrations/20261202123849_discovery_radius.sql) | Search radii for weekly watches and radius-specific market comparisons |
| [20261202150000_proposal_share_recovery.sql](supabase/migrations/20261202150000_proposal_share_recovery.sql) | Recover a published proposal URL in its owner's editor |
| [20261202150010_proposal_email.sql](supabase/migrations/20261202150010_proposal_email.sql) | Email consent attestations and duplicate-send protection |
| [20261202150020_proposal_telegram.sql](supabase/migrations/20261202150020_proposal_telegram.sql) | Single-use Telegram invitations, private chat connections and delivery attempts |
| [20261203100000_buyer_radar.sql](supabase/migrations/20261203100000_buyer_radar.sql) | Procurement records, source state, private intake, saved searches and alerts |
| [20261203100100_prospect_research.sql](supabase/migrations/20261203100100_prospect_research.sql) | Contact provenance and suppression, competitor reports, prospect research and reminders |
| [20261203100200_studio_proposals.sql](supabase/migrations/20261203100200_studio_proposals.sql) | Concept sharing, service templates, reviewed offers and version-specific acceptance |
| [20261203100300_agency_packages.sql](supabase/migrations/20261203100300_agency_packages.sql) | Bulk package and contact jobs, plan allowances and private video storage |
| [20261213183345_quick_pitches.sql](supabase/migrations/20261213183345_quick_pitches.sql) | Saving sourced contacts, durable pitch requests and proposals for businesses without a website |
| [20261214101709_international_buyer_sources.sql](supabase/migrations/20261214101709_international_buyer_sources.sql) | International buyer source support |
| [20261214113344_lead_workflow.sql](supabase/migrations/20261214113344_lead_workflow.sql) | Leads pipeline, delivery reminders and won deal estimates |

The timestamped files are the migration source of truth. The project configuration disables seeding. The base migration installs the plan catalog, and public demo businesses stay in application code. [CLI configuration](supabase/config.toml) · [Seed file](supabase/seed.sql)

## Install with SQL Editor

1. In a **fresh, dedicated** hosted project, open **SQL Editor → New query**. Open the [SQL installer](supabase/install-fresh.sql) as raw text and paste the entire file, including its outer `begin;` and `commit;`.
2. Run the complete file once. The installer checks for managed Supabase prerequisites, existing application relations, a preexisting `private` schema, Auth users, the PitchAudit bucket and existing CLI migration history. All migration bodies run in one transaction. If it fails, inspect the first error and use the existing-project process if the target already contains application objects.
3. Run the [verification query](#verify-the-installation). Record the project reference and the exact repository revision used to install it.
4. Before **any subsequent CLI migration push**, align the CLI history. SQL Editor executes the SQL directly and leaves the versions unrecorded. After a successful full install from this revision, log in and link as above. Run `migration list --remote` and mark only the installed versions missing from the remote column. If every version listed below is absent, run the following commands. [Supabase migration history and repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)

```sh
npx supabase@3.5.0 migration repair 20261201150035 20261201151852 20261201153141 20261201153944 20261201193117 20261202112710 20261202112754 20261202123849 20261202150000 20261202150010 20261202150020 20261203100000 20261203100100 20261203100200 20261203100300 20261213183345 20261214101709 20261214113344 --status applied --remote
npx supabase@3.5.0 migration list --remote
npx supabase@3.5.0 db push --remote --dry-run
```

The repair records version numbers only. The dry run should have nothing pending for this revision. Leave the generated installer outside `supabase/migrations` so future pushes apply each source file once.

## Existing projects

**Leads** uses the existing Supabase project. Apply the [lead workflow migration](supabase/migrations/20261214113344_lead_workflow.sql) once after quick pitches, before deploying the updated app. The fresh installer includes it. Keep the reminder worker running. Confirmed email and Telegram submissions and the first explicit **Mark sent** action on a proposal schedule a reminder for three days later on open leads. Custom dates take precedence. Proposal decisions and **Mark replied** stop automatic reminders. Closing a deal clears its reminder. A view, link copy or messaging app launch alone never marks a proposal sent.

**Quick pitches** use the existing project. Apply [20261213183345_quick_pitches.sql](supabase/migrations/20261213183345_quick_pitches.sql) once after the agency packages migration or the client acquisition upgrade below. The migration adds a service-only request table and supports new-site proposals and their private outreach drafts without an audit. Keep the existing audit worker and package recovery schedule enabled. The fresh installer already includes this migration.

**For an existing project with Discover through `20261202123849`**, run the full [client acquisition upgrade](supabase/upgrade-client-acquisition.sql) once in SQL Editor. It installs the three proposal-delivery prerequisites before the four acquisition migrations and preserves existing delivery records. If an earlier copy failed with `42P01` on `public.proposal_email_requests`, open a new query and run this updated file from `begin;` through `commit;`. A failed whole-file transaction rolls back. For CLI-managed installations, apply the pending individual migrations in timestamp order. [Release and rollback guide](ACQUISITION-RELEASE.md)

**To enable proposal delivery on an existing SiteToPitch installation**, open Supabase → SQL Editor → New query and run the full [proposal delivery upgrade](supabase/upgrade-proposal-delivery.sql). It adds link recovery, email receipts and Telegram invitations in one transaction. Earlier public proposal links continue to work. Owners can paste an existing link into its editor to reuse it across sessions. When reconciling CLI history, this bundle covers versions `20261202150000`, `20261202150010` and `20261202150020`. [Provider setup](ENVIRONMENT.md#proposal-delivery)

**If Discover is already installed**, apply [the radius migration](supabase/migrations/20261202123849_discovery_radius.sql) once in the project's SQL Editor. Existing market watches use a 15 km radius.

**If your installation predates Discover** and has the five migrations through `20261201193117_lifetime_offer.sql`, run [upgrade-discover.sql](supabase/upgrade-discover.sql) once in SQL Editor. This bundle includes the radius migration. When you use SQL Editor, record the installed versions as applied before your next CLI push.

1. Back up the target and confirm its project reference. Compare the deployed repository revision and `npx supabase@3.5.0 migration list --remote` with the migrations above.
2. When history matches the installed prefix, inspect `npx supabase@3.5.0 db push --remote --dry-run`. If it lists only the expected pending migrations, apply them with `npx supabase@3.5.0 db push --remote` and recheck the list.
3. If existing objects lack migration history, reconcile their actual definitions, policies, grants, functions, triggers and seed changes with the corresponding source migration or a known successful deployment record. Mark only versions you can verify as fully applied. A table name or a passing smoke check alone cannot establish that a migration finished.
4. If you find a partial migration, unrelated application objects or remote versions missing from this checkout, recover the deployed migration files and compare against a staging copy first. Use a reviewed forward migration for any differences and resolve history before the next push. Replaying the complete installer or resetting a populated project risks existing data and permissions. [Supabase migration workflow](https://supabase.com/docs/guides/deployment/database-migrations)

## Verify the installation

Run this read-only query in the target SQL Editor after a successful install. Each row should say `ready`. The results contain only check names and status. CLI history is verified separately with `migration list --remote`.

```sql
with checks(name, ok) as (
  values
    ('Auth workspace trigger', exists (
      select from pg_trigger where tgrelid = 'auth.users'::regclass
      and tgname = 'provision_workspace' and tgenabled in ('O','A')
    )),
    ('Plan catalog', (select count(*) = 3 from public.plans
      where id in ('free','professional','agency'))),
    ('Workspace row security', (select relrowsecurity from pg_class
      where oid = to_regclass('public.workspaces'))),
    ('Private image bucket', exists (
      select from storage.buckets where id = 'pitchaudit-media' and public is false
      and file_size_limit = 1048576
    )),
    ('Advertising attribution', to_regprocedure(
      'public.record_ad_evidence(uuid,uuid,text,text,boolean)') is not null),
    ('Engagement email queue', to_regclass('public.engagement_email_delivery') is not null),
    ('Proposal delivery', to_regprocedure('public.set_proposal_delivery_link(uuid,uuid,text,text)') is not null
      and to_regclass('public.proposal_email_requests') is not null
      and to_regprocedure('public.proposal_telegram_step(uuid,uuid,text,text,text)') is not null),
    ('Engagement read policy', exists (
      select from pg_policies where schemaname = 'public' and tablename = 'proposal_events'
      and policyname = 'workspace_read' and qual like '%analytics_allowed%'
    )),
    ('Lifetime billing', to_regprocedure('public.billing_state(uuid)') is not null
      and to_regprocedure('public.fulfill_lifetime(uuid,text,text,bigint,integer)') is not null),
    ('Quick pitches', to_regclass('public.quick_pitches') is not null
      and to_regprocedure('public.save_discovery_lead(uuid,jsonb,jsonb)') is not null
      and to_regprocedure('public.start_quick_pitch(uuid,uuid,uuid,text,jsonb,integer)') is not null
      and to_regprocedure('public.finish_quick_pitch(uuid,uuid,jsonb,jsonb,jsonb,text)') is not null),
    ('Protected checkout', has_function_privilege('service_role',
      to_regprocedure('public.reserve_offer_checkout(uuid,text,text)'), 'EXECUTE')
      and not has_function_privilege('authenticated',
      to_regprocedure('public.reserve_offer_checkout(uuid,text,text)'), 'EXECUTE')
      and not has_function_privilege('anon',
      to_regprocedure('public.reserve_offer_checkout(uuid,text,text)'), 'EXECUTE'))
)
select name, case when ok then 'ready' else 'check configuration' end as status
from checks order by name;
```

## Ownership

Each Auth user owns one workspace. Creating an Auth user creates their profile, membership, subscription row, branding record and starter credit balance in one transaction. Membership policies consult the profile suspension state. Browser roles have read-only grants on their allowed tables and require workspace membership. Share-link hashes, webhook events, payments and queue leases have no direct browser grants. The service role performs mutations after the server validates the session and binds the workspace ID. Each write involving an existing record scopes its lookup to that workspace. Do not use the secret key in a browser or browser worker.

| Area | Records |
| --- | --- |
| Accounts | profiles, workspaces, workspace_members, agency_branding |
| Plans and payments | plans, subscriptions, payments, credit_balances, credit_transactions, webhook_events |
| Prospect pipeline | businesses, prospects, prospect_notes, business_evidence, activity_logs |
| Website intelligence | website_audits, audit_findings, technology_detections, advertisement_signals, opportunity_scores |
| Packages and proposals | quick_pitches, redesign_projects, redesign_versions, proposals, proposal_sections, proposal_share_links, proposal_events, outreach_drafts |
| Operations | background_jobs, monitoring_targets, monitoring_events, api_usage, notifications, engagement_email_delivery, private.rate_limits, private.admin_logs, private.offer_rollout |

## Queue and credits

A package reserves one audit credit and supports redesigns and proposals from the resulting evidence. The free starter allowance is one audit. Each lifetime purchase and eligible new monthly subscription grants 60 packages per UTC calendar month. The allowance refreshes on the first usage or balance check in a new month. Existing subscribers retain their prior allowance, and previously purchased credits carry forward. Audits use the plan allowance before purchased credits. PostgreSQL locks the balance while reserving a credit. An in-flight audit or completed audit under six hours old is reused for the same prospect and workspace. Anonymous audits use separate opaque tokens, daily quotas and limited scans. The public API expires reports after 24 hours. The monitoring scheduler removes expired anonymous audits when it runs.

Quick pitches reuse the most recent in-progress or completed audit for the same prospect and URL. A new audit needs approval for up to one credit. Leads without a website skip the audit and generate a proposal and outreach draft for zero audit credits.

Workers acquire a queue lease for eight minutes. Only the active lease can write results. Claimed jobs recover after expiration. A terminal failure after three attempts releases the original reservation. Unused credits from a previous allowance period expire. Monitoring has its own plan quota. Its scheduled checks do not debit a sales package.

Signed Stripe events are recorded and applied transactionally. Unique payment references independently protect against equivalent events with different IDs. Partial refunds reverse a proportional number of previously purchased credit-pack credits, rounded upward, and consumed credits can leave a negative purchased-credit balance. Subscription IDs are associated through the billing customer created for the workspace. Recurring access requires an active or trialing subscription inside its verified validity period. Lifetime access is independent of subscription status and remains active until the lifetime payment is fully refunded.

## Media and retention

Manual advertising evidence retains the source URL, note, observation date and confirmation status. User-supplied links alone leave the measured priority unchanged. A confirmed observation carries for 30 days when scoring new audits, with medium confidence. The current report and normalized score update together.

The private `pitchaudit-media` bucket stores browser screenshots and raster agency logos. Server-side storage operations limit uploaded file size to one MiB. Public proposal responses expose signed media links valid for ten minutes. Revoking a proposal invalidates its share token immediately. Previously issued signed media URLs remain valid until expiry. Workspace deletion cascades relational records and removes private storage objects first.

## Local verification and bundle maintenance

Regenerate the standalone installer after adding reviewed migration files. The generator sorts by version, checks for duplicate timestamps and includes each source body once. Check mode detects an outdated copy and leaves files untouched.

```sh
node supabase/build-install-sql.mjs
node supabase/build-install-sql.mjs --check
node --import tsx --test tests/backend.test.ts
```

Run `npm test`. The backend integration suite executes the actual migration against an embedded PostgreSQL runtime, with minimal local equivalents of the Supabase roles and managed Auth and Storage schemas. It exercises RLS, direct-write denial, reservation rollback, job retries, share links and payment replay. Hosted deployment also needs an Auth, Storage and Stripe test-mode smoke test. No hosted project is selected by the repository.

References include the [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security) and [Supabase SSR session guidance](https://supabase.com/docs/guides/auth/server-side/advanced-guide).

For the optional live staging journey, configure a dedicated hosted test project, deploy the app and start its worker. Set `PITCHAUDIT_TEST_PROJECT_URL` to the staging Supabase URL and a delivery domain under your control in `PITCHAUDIT_TEST_EMAIL_DOMAIN`. Run `node --env-file=.env.local --import tsx tests/integration/staging-backend.ts`. The script creates a unique user and confirms only its own generated test identity using the staging service key, then checks session validity, a real audit, redesign, proposal, sharing and revocation. It cleans up its generated user.


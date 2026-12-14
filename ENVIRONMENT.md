# SiteToPitch environment configuration

For a working account, set the application origin, the Supabase project URL, its public key and its server secret. Apply this repository’s migrations and configure the Auth provider in that same Supabase project. Billing, audits and the public contact form have their own settings below. You can build and view the public marketing pages with the Supabase group empty.

## Choose the target first

| Target | Where to enter settings | Values to use |
| --- | --- | --- |
| Local Next.js app | Copy `.env.example` to `.env.local` in the repository root. Change `NEXT_PUBLIC_APP_URL` and, for a local native worker, `APP_URL` to `http://localhost:3000` before running `npm run dev`. | Development Supabase project, Stripe test mode, test inboxes. |
| Vercel Development | Project → Settings → Environment Variables → **Development**. From a linked checkout use `vercel env pull .env.local --environment=development` to download available development values. | Development APIs and origin. Keep locally generated secrets in your own secret manager. |
| Vercel Preview | Same panel → **Preview**. You can scope a value to a specific branch. Rebuild the preview with these settings. | Dedicated staging Supabase project and application origin, Stripe test prices and webhook, separate sender/keys. A stable staging hostname makes OAuth and webhook redirects repeatable. |
| Vercel Production | Same panel → **Production**, then deploy. | Production origin `https://sitetopitch.com`, production Supabase project and production sender. Enable live Stripe only after a test-mode checkout and signed webhook succeed. |
| Operator machine or CI | Set variables in the runner’s secret store or supply an ignored environment file to the command. | Use credentials for the intended project. Provisioning and test variables live here. |

Next.js embeds `NEXT_PUBLIC_*` variables in browser code at build time. A preview build retains those values when promoted, so build the production deployment with production public values. Vercel captures environment settings per deployment. Redeploy after edits. Public metadata, sitemap, tracker CSP and Supabase CSP also depend on build settings. Native worker and standalone Node scripts read their process environment. Use `node --env-file=.env.local --import tsx …` when running them from a file. The Playwright runner likewise takes values from its own shell/CI environment. [Vercel environment variables](https://vercel.com/docs/environment-variables) · [Next.js environment loading](https://nextjs.org/docs/app/guides/environment-variables)

In the tables, **public** means safe to expose to visitors, **server** means operational configuration used on the server, and **secret** means private credentials. Use the tables for locations and formats. The checked-in [.env.example](.env.example) leaves credentials blank.

### Current production URLs and a future domain change

| Setting | Production value today | When changing the app hostname |
| --- | --- | --- |
| Vercel Production → `NEXT_PUBLIC_APP_URL`, plus `APP_URL` on any native production worker | `https://sitetopitch.com` | Update both applicable settings, rebuild Production and restart any native worker. |
| Supabase Auth → Site URL and allowed app redirects | Site URL `https://sitetopitch.com`. The default PKCE flow returns to `https://sitetopitch.com/auth/callback` with a query string. Custom token-hash email templates may use `/auth/confirm`. | Add the new origin and exact callback patterns before switching. Keep the old origin available through the lifetime of outstanding email links. [Auth allowlist entries](AUTH-SETUP.md) |
| Google OAuth → authorized JavaScript origins and redirect URI | Origin `https://sitetopitch.com`. Redirect URI is the exact Supabase-provided `https://<project-ref>.supabase.co/auth/v1/callback`. | Add the new app origin. The Google redirect URI changes only if the Supabase Auth hostname changes. |
| Stripe Workbench → webhook destination | `https://sitetopitch.com/api/billing/webhook` | Update the destination. Copy the matching signing secret if you create a new endpoint. |
| Google Maps browser key, Search Console and optional event tracker | HTTP referrer `https://sitetopitch.com/*`, corresponding Search Console property and registered tracker host | Add the new referrer and verify the new property/entry. Update their app settings if the provider issues new values. |

For mail, use a sending domain whose DNS you control. Specify a verified sender independently in Supabase Auth and in the application email settings. The sender can use a verified subdomain of sitetopitch.com.

## Accounts and workspaces

Set these in the web app environment for each connected local, Preview or Production deployment.

| Variable | Requirement / visibility | Source, format and use |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Required for deployed account and billing links · public | Set Production to `https://sitetopitch.com`. Use your own stable staging origin in Preview and `http://localhost:3000` in local Development. Local helper defaults to the latter. Used for server-generated links, payment return URLs and origin checks. Public search metadata uses the production domain independently. |
| `NEXT_PUBLIC_SUPABASE_URL` | Accounts · public | Supabase project **Connect** dialog → Project URL. Typical form `https://<project-ref>.supabase.co`. Use the same project for database, Storage and Auth. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Accounts · public | Project **Connect** or **Settings → API Keys** → publishable key, `sb_publishable_…`. This is the preferred browser key. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Alternative public key | Legacy `anon` JWT from the same project’s API Keys panel. The client accepts this name when the publishable key above is empty. |
| `SUPABASE_SERVICE_ROLE_KEY` | Account-enabled web runtime · **secret** | Supabase **Settings → API Keys**. Use the project’s privileged server key (`sb_secret_…` or legacy `service_role` JWT). Enter it under this exact variable name. The server uses it for workspace RPCs, admin operations and private media. |
| `ADMIN_USER_IDS` | Optional admin console · server | Comma-separated UUIDs copied from **Authentication → Users** for authorized staff in this project. Blank grants no console access. |

The Node startup check expects a complete Supabase group when enabling workspaces. Before the first signup, follow the version-pinned remote CLI commands or the fresh-project SQL Editor instructions in the database guide. They install the workspace trigger, access policies, functions and private Storage. [Database setup](DATABASE.md) · [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

**Email confirmation and recovery.** In Supabase **Authentication → URL Configuration**, enter the app origin as Site URL and add the exact query-bearing callback variants used for onboarding, dashboard and reset. The default signup and reset templates use `{{ .ConfirmationURL }}` and return through the PKCE handler at `/auth/callback`. Only custom token-hash templates use `/auth/confirm`. Enable Email signup and Confirm email. For public delivery, set custom SMTP in Supabase Auth. Resend SMTP uses `smtp.resend.com`, port `465` with TLS, username `resend`, a Resend sending key as the password and a sender on a verified domain. Supabase’s default SMTP restricts recipients. [Exact allowlist and template instructions](AUTH-SETUP.md) · [Supabase Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp) · [Resend SMTP](https://resend.com/docs/send-with-smtp)

**Google sign-in.** Open your existing **Web application** OAuth client in **Google Cloud → Google Auth Platform → Clients**. Add the exact callback displayed by Supabase, normally `https://<project-ref>.supabase.co/auth/v1/callback`, as an authorized redirect URI. Configure the app origin and consent audience in Google. Paste the client ID and secret into **Supabase → Authentication → Sign In / Providers → Google** and enable it. Supabase stores the OAuth credentials. The app uses its public Supabase configuration to start sign-in, then receives the session at `/auth/callback`. Each environment needs a matching project, origin, OAuth redirect and allowed app callback. [Google OAuth setup](AUTH-SETUP.md) · [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## Hosted audits, limits and schedules

| Variable | Requirement / visibility | Source, target and format |
| --- | --- | --- |
| `VERCEL_SANDBOX_SNAPSHOT_ID` | Hosted auditing · server | Prepare the snapshot in the linked Vercel project. Run `node --env-file=.env.local --import tsx worker/prepare-sandbox.ts` from the repository root. Copy the exact printed ID into the Vercel environment running audits. Rebuild the snapshot after worker, browser or runtime changes. |
| `CRON_SECRET` | Scheduled jobs · **secret** | Generate an independent random value of at least 32 characters. Set in Vercel Production. Set a separate value in staging for authenticated manual schedule checks. Vercel sends `Authorization: Bearer <secret>`. |
| `RATE_LIMIT_SECRET` | Public audits, proposal engagement and contact submissions · **secret** | Generate at least 32 random characters per web environment. Used to hash rate-limit identities. Supabase stores the counters. |
| `PUBLIC_AUDITS_PER_DAY` | Optional limit · server | Positive integer for the shared public-audit daily budget. Default `50`. Each network also receives up to three public submissions per 24 hours. |
| `PAGESPEED_API_KEY` | Optional full-audit measurements · **secret** | Google Cloud API key with **PageSpeed Insights API** enabled. Restrict the key to this API. Set on the hosted function or the standalone worker. Without it, the report records the missing measurement. |
| `AI_API_KEY` | Optional AI prioritization · **secret** | API key from the selected compatible provider. Set on the hosted function or standalone worker alongside `AI_MODEL`. |
| `AI_MODEL` | Required when enabling AI · server | Exact model ID from the chosen provider’s model catalog. Select a model supporting Chat Completions, `max_completion_tokens` and strict JSON Schema structured output. Without a usable model, the report uses deterministic recommendations. |
| `AI_BASE_URL` | Optional provider override · server | Trusted HTTPS API base with no embedded credentials. Default `https://api.openai.com/v1`. The app appends `/chat/completions`. |

The hosted path runs one job after an enqueue. The snapshot runner receives the job and isolated runtime assets. Provider keys stay on the trusted function. Vercel Sandbox normally authenticates using project-scoped OIDC on Vercel. For local snapshot preparation, link the project and pull its development environment. The SDK can read the issued `VERCEL_OIDC_TOKEN`. Refresh the local token with another pull when it expires. For an external CI runner using an access token, provide **all three** settings below. [Sandbox authentication](https://vercel.com/docs/sandbox/concepts/authentication) · [SiteToPitch worker setup](worker/README.md)

| Variable | Target / visibility | Source and format |
| --- | --- | --- |
| `VERCEL_OIDC_TOKEN` | Local linked SDK or Vercel runtime · **secret** | Vercel-issued short-lived identity. Hosted deployments use managed runtime identity. Local `vercel env pull` tokens expire after about 12 hours. |
| `VERCEL_TOKEN` | External provisioning CI alternative · **secret** | Vercel account access token authorized for the intended team/project and Sandbox operations. |
| `VERCEL_TEAM_ID` | With CI token · server | Team ID in Vercel team settings or `.vercel/project.json` under `orgId` after linking, typically `team_…`. |
| `VERCEL_PROJECT_ID` | With CI token · server | Project ID in Vercel project settings or `.vercel/project.json` under `projectId`, typically `prj_…`. |

[vercel.json](vercel.json) schedules `GET /api/cron/audits` every minute, `GET /api/cron/monitoring` daily at 08:00 UTC and `GET /api/cron/email` daily at 08:10 UTC. Vercel invokes production schedules. Preview/local deployments can exercise the same routes by sending their own matching bearer token. The minute schedule requires a plan supporting that frequency. [Vercel cron security](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) · [Cron plan limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) · [PageSpeed setup](https://developers.google.com/speed/docs/insights/v5/get-started) · [Structured output](https://developers.openai.com/api/docs/guides/structured-outputs)

Generate fresh values in a trusted checkout with the following command. It writes four independent secrets to a new Git-ignored file and prints nothing. Open the file privately, copy the needed values into the relevant secret store and keep that file out of deploy artifacts. The exclusive-create flag protects an existing file.

```sh
node -e "const fs=require('node:fs'),c=require('node:crypto'),names=['CRON_SECRET','RATE_LIMIT_SECRET','WORKER_API_TOKEN','BROWSER_CAPTURE_TOKEN'];fs.writeFileSync('.env.generated.local',names.map(n=>n+'='+c.randomBytes(32).toString('hex')).join('\n')+'\n',{flag:'wx',mode:0o600})"
```

## Stripe checkout and entitlements

Set these on the server in the web environment that hosts checkout and the webhook. Use Stripe test-mode values for local and Preview. Generate each mode’s prices and signing secret in that same mode. Hosted Checkout uses the server key and redirects the browser to Stripe.

| Variable | Requirement / visibility | Source, format and use |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Billing · **secret** | Stripe Dashboard → API keys. Local/Preview `sk_test_…`, Production live `sk_live_…`. |
| `STRIPE_PRICE_LIFETIME` | Lifetime purchases · server | Product catalog → Price ID (`price_…`) for a **one-time USD 199.00** payment. |
| `STRIPE_PRICE_MONTHLY` | Subscription purchases · server | A **different Price ID** for **USD 199.00 recurring every one month**. Create a new Price if the existing monthly Price is USD 99.00. Use its new ID and rebuild the target deployment. |
| `STRIPE_WEBHOOK_SECRET` | Payment reconciliation · **secret** | Stripe Workbench → Webhooks/Event destinations → target endpoint → signing secret (`whsec_…`). For local forwarding, use the separate secret printed by `stripe listen --forward-to localhost:3000/api/billing/webhook`. |
| `STRIPE_LIVE_ENABLED` | Live charging gate · server | Default off. Literal `true` admits a live secret key. Keep `false` for test-mode exercise. |
| `STRIPE_PRICE_PRO_MONTH`, `STRIPE_PRICE_PRO_YEAR` | Historical Professional customers · server | Original monthly and yearly Price IDs from the Stripe catalog in the same account/mode. |
| `STRIPE_PRICE_AGENCY_MONTH`, `STRIPE_PRICE_AGENCY_YEAR` | Historical Agency customers · server | Original Agency monthly and yearly Price IDs. |
| `STRIPE_PRICE_CREDITS` | Historical credit purchases · server | Original credit-pack Price ID for reconciling legacy sessions. Fresh deployments without historical purchases can leave the five legacy IDs blank. |

Register the public HTTPS destination `https://<your-app-host>/api/billing/webhook`. Subscribe to the eight events handled by [stripe-events.ts](lib/server/stripe-events.ts): `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed` and `charge.refunded`. Configure the Stripe customer portal for existing subscribers. The offer switch occurs at 00:00 on December 17, 2026 in Asia/Karachi, equivalent to December 16 at 19:00 UTC. [Stripe Prices](https://docs.stripe.com/products-prices/manage-prices) · [Stripe keys](https://docs.stripe.com/keys) · [Webhook setup and testing](https://docs.stripe.com/webhooks)

## Resend application emails

| Variable | Requirement / visibility | Source, target and format |
| --- | --- | --- |
| `RESEND_API_KEY` | Contact, engagement and requested proposal emails · **secret** | Resend → API Keys → create a sending key (`re_…`) for your verified sending domain. Set in the web environment. |
| `EMAIL_FROM` | Application email sender, configured server-side | An address on that verified domain, e.g. `notifications@your-domain.example`. A bare mailbox works for the API and the optional Auth provisioning command. |
| `CONTACT_INBOX` | Contact form only · server | Monitored recipient mailbox, e.g. `support@your-domain.example`. The contact form sets the visitor’s email as Reply-To. |

The contact route also uses Supabase and `RATE_LIMIT_SECRET`. Engagement notifications go to the confirmed workspace owner when enabled in their preferences. The email cron retries pending delivery. Signup and recovery messages originate from Supabase Auth using its SMTP configuration above. Set a verified sender and distinct test recipients for Preview. [Resend domains](https://resend.com/docs/dashboard/domains/introduction) · [Resend sending keys](https://resend.com/docs/dashboard/api-keys/introduction)

## Proposal delivery

1. Run the [proposal delivery SQL upgrade](supabase/upgrade-proposal-delivery.sql) against your existing SiteToPitch database. New installations include it in the full installer.
2. For direct **email**, set `RESEND_API_KEY` and `EMAIL_FROM` for the verified sender as described above. Each send requires the workspace user to confirm that the recipient requested the proposal or consented to receive it. A successful response means Resend accepted the email. [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction)
3. **WhatsApp** and **SMS** open a draft containing the published proposal URL. The sender reviews it and presses Send in their own app. These channels require zero provider keys. SMS requires a device with a messaging app. Copy the message from the editor if the app does not support filling the draft.
4. For **Telegram**, create a dedicated bot with `/newbot` in [BotFather](https://t.me/BotFather). Set all three server variables below in **Vercel → Project → Settings → Environment Variables → Production**. Redeploy for the changes to take effect.

| Variable | Value |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Secret token issued by BotFather for this bot |
| `TELEGRAM_BOT_USERNAME` | Bot username without the leading @ |
| `TELEGRAM_WEBHOOK_SECRET` | A separate random secret. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` |

5. On a trusted machine with Node.js 22.9+ and this repository, set those same three variables and `NEXT_PUBLIC_APP_URL=https://sitetopitch.com` in the operator environment or an untracked `.env.local`. Run `npm run telegram:webhook`. It verifies the bot identity, registers the webhook at `https://sitetopitch.com/api/telegram/webhook` with Telegram and confirms the URL. Repeat after changing the bot or webhook secret. [Telegram webhook reference](https://core.telegram.org/bots/api#setwebhook)
6. Open **Dashboard → Proposals**, select a proposal and publish it. On the Telegram tab, generate an invitation and give it privately to the intended client. It expires after 30 minutes. Once the client presses **Start** in the bot chat, refresh the connection, verify the recipient, and send. Clients can send `/stop` to disconnect. [Telegram bot links](https://core.telegram.org/bots/features#deep-linking)

## Discovery, maps and public-site integrations

| Acquisition feature | Server-side environment | Behavior |
| --- | --- | --- |
| UK procurement | `RADAR_UK_ENABLED` | Enabled by default. Set to `false` to pause the UK feed. Scheduled runs authenticate using the existing `CRON_SECRET`. |
| Private request verification | `RADAR_AUTHORIZED_SOURCE_HOSTS` | Optional comma-separated exact hostnames for which the operator has permission to fetch and use opportunity listings. Empty gives private intake without automatic verification of imported pages. |
| Radar AI | `RADAR_AI_ENABLED`, `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | Off by default. The model can interpret permitted source evidence. Verified source state and scoring are checked independently. |
| Radar emails | `RESEND_API_KEY`, `EMAIL_FROM`, `NEXT_PUBLIC_APP_URL` | Optional confirmed-owner email digests and signed unsubscribe links. In-app saved searches work independently. |
| Video narration | `PITCH_TTS_API_KEY`, `PITCH_TTS_MODEL` | Optional OpenAI Speech API credential and enabled speech model, e.g. `gpt-4o-mini-tts`. Captions and browser video recording work independently. Audio is requested only when the user chooses narration. [Speech API](https://developers.openai.com/api/docs/guides/text-to-speech) |

The research, comparisons, designer, proposal acceptance and bulk package queue use the existing hosted application configuration. The integration screen reports configured capabilities. [Active Buyer Radar providers](RADAR.md) · [Acquisition release](ACQUISITION-RELEASE.md)

| Variable | Requirement / visibility | Source, target and format |
| --- | --- | --- |
| `DISCOVERY_OVERPASS_URL` | Optional open-data discovery endpoint · server | Search uses Overture Places. Leave blank to use the default public Overpass interpreter for the OpenStreetMap fallback. For a dedicated service, supply its complete HTTPS interpreter URL. City coordinates are bundled. |
| `INEGI_DENUE_TOKEN` | Optional Mexico business directory · server | Register for a token through [INEGI DENUE](https://www.inegi.org.mx/servicios/api_denue.html). Leave blank to skip DENUE. Keep this credential server-side. Map discovery remains available. |
| `DATAFORSEO_LOGIN` | Business listings, Maps and Ad Opportunities · **secret** | DataForSEO dashboard → API Access login, typically an account email. Set server-side with the API password. |
| `DATAFORSEO_PASSWORD` | Business listings, Maps and Ad Opportunities · **secret** | API password from the same API Access screen. The server uses HTTP Basic authentication. |
| `DATAFORSEO_LICENSE_CONFIRMED` | Licensed directory and saved records · server | Default `false`. Set `true` when the agreement covers the intended storage and use of provider data. Enables licensed directory discovery and saving sponsored search results to prospects. |
| `DATAFORSEO_MAPS_ENABLED` | Automatic Google Maps checks · server | Default `false`. Set `true` with both DataForSEO credentials and license confirmation above on a funded account with [Google Maps Live Advanced](https://docs.dataforseo.com/v3/serp/google/maps/live/advanced/) access. Paid workspaces then check leads during Discover and similar-business searches. Weekly watches skip these checks. |
| `DATAFORSEO_MAPS_MAX_LOOKUPS` | Paid request cap · server | Defaults to `30` per search. Use an integer from `1` to `30` to limit spend or `0` to disable. Leads missing a website or phone go first. Each checked lead adds one [billable Maps request](https://dataforseo.com/pricing/google-serp/google-maps-serp-api) to the underlying search. The workspace still uses one discovery search. |
| `DATAFORSEO_ADS_ENABLED` | Ad Opportunities · server | Set to `true` on a funded account with access and display rights for the Google, Bing and Yahoo Organic Live Advanced endpoints and Google Ads Search Live Advanced. City and state searches share these credentials. A fresh search sends up to three engine requests. For states and provinces, it calls only engines with regional targeting for that area. It also sends up to four advertiser-domain archive requests scoped to the chosen country. [Google](https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/) · [Bing](https://docs.dataforseo.com/v3/serp/bing/organic/live/advanced/) · [Yahoo](https://docs.dataforseo.com/v3/serp/yahoo/organic/live/advanced/) · [Google Ads archive](https://docs.dataforseo.com/v3/serp/google/ads_search/live/advanced/) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Optional native homepage map · public | Browser key from Google Cloud with billing and **Maps JavaScript API** enabled. Restrict by approved site referrers and API. Use separate local/preview restrictions. The interactive local street map works without a key. |
| `GOOGLE_SITE_VERIFICATION` | Optional Search Console verification · public | Copy only the `content` value from the HTML verification meta tag for the intended domain/property. |
| `SHIP_OR_DIE_SCRIPT_SRC` | Optional consent-based tracker · public URL, configured server-side | Exact HTTPS script URL from the organizer’s registered-entry snippet. It also contributes to the CSP at build. Blank disables the integration. |
| `SHIP_OR_DIE_SCRIPT_DATA_JSON` | Optional tracker attributes · public values | Default `{}`. Copy the exact `data-*` names and string values provided in the snippet, e.g. the **shape** `{"data-example":"value"}`. |
| `ERROR_MONITOR_URL` | Optional request-error collection · server | HTTPS endpoint you control that accepts JSON POST events. Blank leaves server logging enabled. Treat any URL containing an embedded credential as secret. |
| `ERROR_MONITOR_TOKEN` | Optional collector credential · **secret** | Bearer token supplied by the collector, when required. |

[DataForSEO API authentication](https://docs.dataforseo.com/v3/auth/) · [Google Maps key restrictions](https://developers.google.com/maps/documentation/javascript/get-api-key) · [Google Search Console setup](https://developers.google.com/search/docs/monitor-debug/search-console-start) · [Tracker registration](https://www.ship-or-die.com/100k-hackathon)

## Standalone native worker and capture process

These settings apply when deliberately running a standalone worker against a local/staging instance. Vercel’s hosted audit dispatcher uses the database queue and the Sandbox snapshot directly.

| Variable | Location / visibility | Source, format and default |
| --- | --- | --- |
| `APP_URL` | Native worker · server | Required absolute destination for the worker’s API requests. Use `http://localhost:3000` for the local queue or `https://sitetopitch.com` for an explicitly configured production worker. HTTPS is required except for loopback in development. |
| `WORKER_API_TOKEN` | Native worker **and** matching web app · **secret** | Same generated 32+ character bearer on both for `/api/worker/*`. Optional on the hosted-only path. |
| `WORKER_POLL_MS` | Native worker · server | Integer from `1000` to `60000` milliseconds. Default `5000`. |
| `BROWSER_CAPTURE_URL` | Native worker · server | Optional capture endpoint, e.g. `http://127.0.0.1:8080/capture`. Set with the capture token to enable native screenshots. |
| `BROWSER_CAPTURE_TOKEN` | Native worker and capture process · **secret** | Same independent 32+ character secret on both sides. |
| `CAPTURE_PORT` | Native capture process · server | Loopback TCP port, default `8080`. Match the port in the worker’s capture URL. |
| `CAPTURE_CHROMIUM_PATH` | Native renderer or local screenshot test · server | Optional absolute Chromium executable path. Default is the Playwright-managed Chromium installation. |

For the native processes use `node --env-file=.env.local --import tsx worker/main.ts` and, if enabling capture, `node --env-file=.env.local --import tsx worker/capture-server.ts`. Server-side PageSpeed and compatible AI choices also apply to native full audits. [Worker operations](worker/README.md)

## Operator, CI and test-only settings

| Variable | Scope / visibility | How to obtain or use it |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Auth provisioning or noninteractive Supabase CLI · **secret** | Create a personal access token for an operator with permission to manage the intended project. Set it only in the operator shell or CI job. [Supabase Account → Access Tokens](https://supabase.com/dashboard/account/tokens) |
| `SUPABASE_DB_PASSWORD` | Optional linked remote database CLI · **secret** | Password for the linked database from its project settings, if using password-based remote commands. The v3 CLI can also use the operator’s authorized access token to obtain a temporary database login. [Supabase CLI v3 authentication changes](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3) |
| `E2E_BASE_URL` | Playwright runner · server | Origin of an already running test instance. If unset, Playwright starts/reuses a development server at `http://127.0.0.1:3027`. |
| `E2E_CHROMIUM_PATH` | Playwright runner · server | Optional absolute path to an installed Chromium executable. Default is the Playwright-managed browser. |
| `PITCHAUDIT_E2E_LIVE` | Optional live workspace journey · server | Literal `true` opts in. Use an isolated Supabase project and an application with a running worker. The test creates a disposable user and audit. |
| `PITCHAUDIT_E2E_EMAIL_DOMAIN` | Live Playwright only · server | Mail domain you control for disposable QA addresses. The runner also reads `NEXT_PUBLIC_SUPABASE_URL` and the staging `SUPABASE_SERVICE_ROLE_KEY`. |
| `PITCHAUDIT_E2E_TARGET_URL` | Live Playwright only · server | Public HTTP(S) URL for your consenting test site, e.g. `https://audit-fixture.your-domain.example/` after replacing the reserved domain. |
| `PITCHAUDIT_TEST_PROJECT_URL` | Standalone staging integration · server | Required exact match for `NEXT_PUBLIC_SUPABASE_URL` in `tests/integration/staging-backend.ts`. |
| `PITCHAUDIT_TEST_EMAIL_DOMAIN` | Standalone staging integration · server | Mail domain under your control for generated users. The script also needs the app origin, public Supabase key, server key, database migrations and an active audit runtime. |

The optional Auth operator command selects its Supabase project using `--project-ref <ref>`. Copy the project’s 20-character reference from its Supabase settings. With `SUPABASE_ACCESS_TOKEN` and `EMAIL_FROM` in the operator shell, the following command checks SMTP and signup confirmation settings. Pass `--apply` after reviewing the proposed setting names. Supply a sending key under `RESEND_API_KEY` in that shell when installing or rotating the SMTP credential. The command supports an Auth-specific Resend sending key and leaves Google OAuth credentials in the Supabase provider dashboard. [Operator script](scripts/auth-smtp.ts) · [Supabase CLI](https://supabase.com/docs/reference/cli/supabase-link) · [Resend SMTP](https://resend.com/docs/send-with-smtp)

```sh
node --import tsx scripts/auth-smtp.ts --project-ref YOUR_PROJECT_REF
```

**Platform-provided values.** Next.js sets `NODE_ENV` and `NEXT_RUNTIME`. Vercel supplies `VERCEL`, which enables use of its trusted forwarding header for rate limits. The sandbox build and runner set `PLAYWRIGHT_BROWSERS_PATH=/vercel/sandbox/browsers`. The native renderer passes through `PATH`, `HOME`, `TMPDIR` and, on Windows when present, `SystemRoot` to Chromium. These require no entries in the Vercel project’s user-defined environment variables.

Run public checks locally with `npm run typecheck`, `npm test` and `npm run test:e2e`. Use the staging credentials and [integration instructions](DATABASE.md) for the separate live journey. To verify configuration operationally, confirm an email signup using the received message, complete Google sign-in, and open the workspace. For paid and audit integrations, submit a Stripe test checkout and a staging audit, then verify the signed billing event and resulting report in the workspace. [Deployment guide](DEPLOYMENT.md)

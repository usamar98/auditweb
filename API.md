# HTTP API

JSON endpoints return `{ "data": ... }` on success and `{ "error": "message" }` on failure. Worker endpoints return their documented machine envelopes. Authenticated browser requests use Supabase session cookies. Mutating browser requests use same-origin POST and JSON, except the logo upload which accepts multipart form data. Domain input must use HTTP or HTTPS. The worker applies DNS, IP, redirect and response restrictions before accessing a website.

## Workspace reads

| Method and route | Result |
| --- | --- |
| GET /api/workspace?page=1 | Workspace profile, usage, measured dashboard totals and lists of up to 100 records |
| GET /api/workspace/audits/{id} | Raw and normalized findings, score, associated prospect and signed screenshot |
| GET /api/workspace/redesigns/{id} | Saved concept, prospect, signed original screenshot |
| GET /api/workspace/quick-pitches | Pending requests for the workspace. Add `?request={id}` to check a specific request and get its proposal ID when ready. |
| GET /api/workspace/proposals/{id} | Proposal, ordered sections, branding, evidence and eligible engagement events |
| GET /api/workspace/proposals/{id}/pdf | Authenticated paid-plan PDF download |
| GET /api/workspace/export | CSV of user-imported prospects, with spreadsheet formula escaping |
| GET /api/workspace/ad-opportunities/locations?q=New%20York&country=US | City and state suggestions for the selected two-letter country code. Each item in `data.items` has `label`, `value` and `kind` (`city` or `state`). Suggestions use no Discover allowance or provider requests. |

## Workspace mutations

POST to `/api/workspace/{action}`. The verified session determines the workspace. The client supplies record IDs only for records it owns.

| Action | JSON request fields |
| --- | --- |
| prospect | url, optional name, industry, location, contact and source |
| import | rows, an array of up to 500 prospects |
| prospect-update | id, optional status, tags and notes |
| audit | prospectId or url. Returns audit id and jobId |
| bulk-audit | ids, up to 60 prospect IDs with eligible paid access |
| discover | industry, city, two-letter country, optional language, optional radiusKm (5, 10, 15, 25, 50 or null), optional minRating for licensed listings. Omit radiusKm for 15 km or pass null for a city search with no distance limit. Returns up to 30 matching businesses with optional Google Maps checks. |
| ad-opportunities/search | `niche`, `city` (city, state or province text), two-letter `country`, optional `locationKind`. Send `auto` for typed text, or the suggestion's `city` or `state` kind and value. Older callers can omit the kind to keep existing city resolution. |
| ad-opportunities/save | `token` from a result's `saveToken`. Saves its evidence to a prospect when the installation permits storage. |
| ad-evidence | prospectId, sourceUrl, evidence, confirmed. Records the dated observation and updates the current report for confirmed activity |
| advertising-review | prospectId and adCopy. Compares supplied terms with the latest completed audit’s title, description and headings and saves the observation. |
| redesign | auditId and optional structured content overrides |
| find-lead-website | Signed opportunity with a market and map location. Checks another directory using one discovery search. Returns a possible website for review or a null suggestion. |
| save-lead-website | A business url and either a prospectId or a signed opportunity. Fills an empty prospect website and preserves the original directory evidence. |
| quick-pitch | Unique id (UUID), prospectId or signed opportunity, website (URL or null), options (template, price, timeline, currency), maxCredits (0 or 1). When website is null, require confirmedNewSite set to true and zero audit credits. Creates private drafts only. |
| retry-pitch | id of a pending pitch request. Reuses the approved audit and terms. |
| proposal | auditId and optional redesignId |
| proposal-update | id and optional title, sections, price, timeline and ROI assumptions |
| duplicate / publish / revoke | id. Publication rotates the token and returns the full share URL |
| outreach | auditId, format and tone. Returns editable draft body |
| restore-share | id and existing active share token. Returns the canonical URL and saves it for the workspace editor |
| proposal-email | proposalId, shareToken, email, consent equal to true, requestId (UUID). Returns HTTP 202 after Resend acceptance |
| proposal-telegram | proposalId, shareToken and action (`status`, `invite` or `send`). Returns connection or delivery status and a short-lived bot link when invited |
| monitoring | prospectId, intervalDays from 1–90 and optional active |
| notifications | id to mark a notification read |
| onboarding / settings | name and optional workspaceType (`agency` or `solo`), website, services, industries, countries, cities, averageProjectValue, customerType, notifyEngagement |
| branding | name, color, contact_email, website, booking_url and three-letter currency |
| logo | multipart field logo, PNG, JPEG or WebP up to one MiB |
| checkout | offer, either lifetime or monthly. Only the active offer can create a Checkout Session |
| portal | empty JSON object. Returns the hosted portal URL |
| account-delete | confirmation equal to DELETE |

## Public tools and sharing

Telegram posts updates to `/api/telegram/webhook` with the bot's registered secret header. A client can link a private chat by starting the bot from the one-time invitation and disconnect by sending `/stop` or blocking the bot. WhatsApp and SMS drafts are prepared locally in the proposal editor.

POST `/api/public/audits` with url and tool kind to enqueue a limited report. Poll GET `/api/public/audits/{token}` until status is completed or failed. Public report access expires after one day. Quotas apply per anonymous network key and across the deployment. The operator must configure RATE_LIMIT_SECRET. On self-hosted deployments without Vercel's trusted forwarding header, anonymous visitors share a bucket.

GET `/api/p/{token}` resolves a published proposal. POST to the same endpoint with event (opened, viewed, section, meeting or contact) and optional section. Clients should respect the visitor's privacy preference when recording events. The engagement endpoint accepts no identity or fingerprint. Use `/p/{token}` for the user-facing page.

## Background services

POST `/api/worker/claim` with worker bearer authentication to retrieve one job. A successful claim returns job with id, lease, url, services and entitlement flags. An empty queue returns job equal to null. POST `/api/worker/complete` with id, lease, result and optional JPEG screenshot as base64. POST `/api/worker/fail` with id, lease and error. A superseded lease returns 409. Schedule GET `/api/cron/monitoring` with `Authorization: Bearer CRON_SECRET` daily or more frequently for large workspaces.

## Billing and discovery configuration

One **Find businesses** submission starts the local search and the selected sources in parallel. The browser keeps each response independent. Switching result views reuses these responses. If a source fails, completed results remain available.

| Source | Request | Monthly Discover usage |
| --- | --- | --- |
| Local businesses | `POST /api/workspace/discover` or `similar-opportunities` for a won client | One search under the existing plan limits |
| Active Buyer Radar | `GET /api/radar/discover?industry=Dentists&city=Leeds&country=GB` | Paid workspace, no additional discovery search |
| Ad opportunities | `POST /api/workspace/ad-opportunities/search` using the same niche, city and country with `locationKind` set to `city` | One more search for a fresh lookup when the ad provider is configured |

All three endpoints and similar-client searches accept an optional `language` field. Omit it to select by country. Supported codes are `en`, `es`, `pt`, `fr`, `de`, `nl`, `it`, `pl`, `tr`, `id` and `ar`. The 16 standard niches have local terms and directory categories. Custom ad keywords are passed through. Language changes do not translate listing names, source quotations or the dashboard.

The Radar response contains `total` and up to 20 `results` ordered by buyer intent and deadline. It checks the authorized public and workspace request pool for active records in the buyer's city and country, then matches the niche and known aliases against buyer details and notice text. EU and Brazilian searches also refresh [public notices](RADAR.md) on demand and include a `coverage` note. Radius and weekly market watches apply to local listings. Radar and ad records retain their own source links and save operations.

An interactive business search may include `denue`, `cnpj` and `sirene` entries alongside the primary map source. Read each item's `source` for attribution. Country registers are excluded from rating-filtered queries and weekly watches.

Vercel calls GET `/api/cron/audits` with the cron bearer secret to process one queued job. Successful enqueue requests also schedule work immediately after the response. The database lease controls concurrency across both entry points.

Schedule GET `/api/cron/email` with the cron bearer secret to retry opted-in owner engagement notifications. Configure Resend credentials and a verified sending address. The delivery queue deduplicates each proposal and engagement event per day.

Configure STRIPE_PRICE_LIFETIME with a USD $199 one-time price and STRIPE_PRICE_MONTHLY with a USD $199 monthly recurring price. Lifetime checkout closes at 2026-12-16 19:00 UTC, when monthly checkout opens. Preserve historical price IDs for existing subscriptions and event reconciliation. Set the server price IDs in the environment and enable a customer billing portal configuration in Stripe. Register the HTTPS endpoint `/api/billing/webhook` with the Stripe account used for checkout. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment_failed and charge.refunded. Configure the endpoint signing secret. Development accepts Stripe test keys. Live keys require the explicit STRIPE_LIVE_ENABLED switch following account validation. Checkout verifies the configured price's currency, amount and recurrence. The return URL has no entitlement authority.

Discover opens to a niche and city search. `POST /api/workspace/discover` returns sourced opportunities with the listing URL, date checked and observed web presence. A numeric radius measures distance from the city centre and can include neighbouring towns. With `"radiusKm": null`, Discover uses the selected city's mapped administrative area or the locality in the listing's address. Coverage is sampled. Weekly watches require a numeric radius. Open-data searches use Overture Places and OpenStreetMap. The free workspace includes three searches per month, each with up to 30 businesses depending on local coverage. City suggestions use bundled GeoNames data. Paid workspaces can use licensed DataForSEO Business Listings when configured. A website audit requires its own explicit action.

With [automatic Google Maps checks](ENVIRONMENT.md#discovery-maps-and-public-site-integrations) enabled, interactive searches can return `maps` with the counts `attempted`, `matched` and `failed`. A unique match adds `googleMaps` with `sourceUrl`, `checkedAt` and `addedWebsite` to the signed opportunity. The original directory ID and source remain intact. Matches can supply a missing website and published contacts. Missing fields, ambiguous results and provider errors leave the existing data in place. Weekly watches do not call the live Maps endpoint.

`GET /api/workspace/discovery-hub` reads the shortlist, won clients and watched markets. Signed search results can include public contact observations. The hub loads saved contacts by prospect ID. Save or remove a result using `save-opportunity` or `unsave-opportunity`. `similar-opportunities` uses a won prospect as a search seed. `watch-market` and `unwatch-market` manage weekly checks. Review links and incoming owner submissions are managed under `/api/workspace/review-intake`. User-entered records remain accessible through manual entry and CSV import.

For a statewide advertiser search, send `{"niche":"roofing","city":"Texas","country":"US","locationKind":"state"}` to `POST /api/workspace/ad-opportunities/search`. The response includes the canonical `location`, resolved `locationKind`, `searchedAt`, per-platform `sources` and up to 12 businesses in `results`. A typed name that resolves to both a city and a state, such as New York, returns HTTP 422 in `auto` mode. Resubmit the selected suggestion's value and kind. Location validation happens before the monthly allowance is used.

A fresh advertiser search uses one paid Discover search. Google, Bing and Yahoo each receive a request when they support the selected state. An engine with no targeting for that state has status `skipped`. Google Ads Transparency Center checks up to four candidate domains for creatives observed in the selected country during the last 30 days. A creative link is evidence of advertising in that country. The response groups it with any city- or state-targeted search placements for that business.

References include [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks) and [DataForSEO Business Listings Search](https://docs.dataforseo.com/v3/business_data/business_listings/search/live/).

## Administration

GET `/api/admin?page=1` returns operational metrics, redacted job data, plans and usage. POST actions support suspend, credits, retry, plan and announcement. Only authenticated, unsuspended IDs in the server-side ADMIN_USER_IDS allowlist have access. Credit adjustments require a unique requestId and reason. Administrative changes write an audit record. Revenue amounts use integer USD cents.


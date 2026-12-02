# Hosted audit runtime

SiteToPitch dispatches audits from Next.js Node.js functions on Vercel. Supabase owns the queue, leases, retry schedule, credit ledger and results. A successful enqueue registers a post-response task through Next.js after(). Each invocation claims at most one job. The authenticated GET /api/cron/audits route handles queued work after interruptions and retries. The browser and website collector execute outside the application function.

## Provision the hosted runtime

1. Configure a Vercel project with Sandbox access, Fluid Compute and the hosted Supabase settings described in the root deployment guide.
2. Install the application packages with npm ci on a development or CI machine. Link the Vercel project with vercel link, then pull its development environment with vercel env pull .env.local. The SDK uses the Vercel OIDC token. For external CI, supply VERCEL_TOKEN, VERCEL_TEAM_ID and VERCEL_PROJECT_ID together.
3. Run node --env-file=.env.local --import tsx worker/prepare-sandbox.ts from the repository root. This explicitly provisions a reusable remote snapshot, installs pinned application runtime dependencies and Chromium in the VM, and prints VERCEL_SANDBOX_SNAPSHOT_ID. Provisioning incurs Vercel Sandbox usage. The machine running the command only needs Node and project dependencies.
4. Add that snapshot ID to the deployment environment. Set CRON_SECRET to a random secret containing at least 32 characters. Set PAGESPEED_API_KEY and AI_API_KEY, AI_BASE_URL, AI_MODEL to enable external measurements and evidence-based priority selection. Add these secrets to the web deployment only.
5. Deploy the app. Enable its recovery cron schedule on a Vercel plan supporting the configured frequency. Run a limited audit and a paid audit with capture in staging. Check terminal job state, screenshot visibility, findings, usage and billing. Run the preparation command again after modifying the scanner, renderer, Playwright version or snapshot runtime. Replace the configured snapshot ID on the next deployment.

The snapshot contains only the listed worker source files and the packages needed to analyze a page. The preparation script sends no environment files, application credentials or customer records. Application and database migrations deploy separately. Review snapshot retention and refresh snapshots before provider expiration.

## Isolation and usage

For each claimed job, the function creates a fresh nonpersistent Sandbox microVM with a 125-second session limit. The website collector runs under its own unprivileged account. The Vercel firewall permits public address ranges and denies private, loopback, link-local and reserved ranges. The collector independently validates HTTP/S URLs, rejects unexpected ports, validates all DNS records, pins the connection address while preserving TLS hostname verification, reapplies checks to each redirect and respects robots rules. Request counts, byte limits and timeouts bound each scan.

The SDK writes only the prospect URL, agency services, business name and audit options into the VM. Collection records normalized evidence and prepares a limited replay of same-origin images, fonts and CSS. It strips executable/embed elements, event handlers, form actions and refresh directives. Before launching Chromium, the function updates the VM firewall to deny all network access. A failure to seal the firewall prevents rendering. Chromium runs with its own sandbox enabled, JavaScript disabled, a restrictive CSP, and request interception that serves only replay assets. Each job stops its VM in a finally block. The function performs optional PageSpeed and AI calls after releasing the VM.

Missing provider results remain null. Static replay can omit client-rendered content and external assets. A pixel provides evidence of a tracking technology. Active advertising needs independent confirmation. PageSpeed scores, LCP and CLS come from lab measurements. INP uses available page-level field data. The transparent scoring model combines observed needs, conversion opportunities, commercial evidence, agency service fit and evidence quality. Structured AI priority output may select only existing finding IDs and fixed discussion roles.

## Native development

Run node --import tsx worker/check-site.ts https://example.com/ for an actual, bounded public HTML audit. To connect a local native worker to a development Supabase-backed application, set APP_URL and a matching WORKER_API_TOKEN, then run node --env-file=.env.local --import tsx worker/main.ts. The local worker polls the same lease API and retries result delivery. The hosted Vercel path uses the database directly and needs no persistent process or worker HTTP token.

For a local browser fixture, install Chromium with npx playwright install chromium, or set CAPTURE_CHROMIUM_PATH to an installed binary. Start npm run capture with a random BROWSER_CAPTURE_TOKEN and optional CAPTURE_PORT. The native worker can use BROWSER_CAPTURE_URL=http://127.0.0.1:8080/capture and the same token. Keep local capture bound to loopback. The hosted path uses the ephemeral Vercel Sandbox renderer.

## Verification

Run npm test for the suite. The worker tests cover HTML facts, URL and DNS restrictions, score calculations, AI output validation, proposal and design generation, failed-job delivery, and authenticated mobile screenshots. Hosted adapter tests exercise resource policy, credential isolation, ordering of collection and network shutdown, VM cleanup on failure, and limited audit behavior. Live Vercel Sandbox provisioning, hosted OIDC and credentialed PageSpeed/AI need the operator’s staging account.

The provider contracts are documented in [Vercel Functions](https://vercel.com/docs/functions), [Vercel Sandbox](https://vercel.com/docs/sandbox/sdk/javascript), [Sandbox network policy](https://vercel.com/docs/sandbox/concepts/firewall), [PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed), [Cheerio document loading](https://cheerio.js.org/docs/basics/loading/), [Playwright networking](https://playwright.dev/docs/network), and [structured model outputs](https://platform.openai.com/docs/guides/structured-outputs).

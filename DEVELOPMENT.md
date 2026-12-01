# Development

Use the root README for the local application and the worker README for managed sandbox setup. Set Node’s environment to development when running the dev server and production when running the production build. Next.js loads `.env.local`. Standalone worker scripts need an explicit environment file or injected variables.

| Check | Command |
| --- | --- |
| TypeScript | `npm run typecheck` |
| ESLint | `npm run lint` |
| Unit, PostgreSQL and worker integration suites | `npm test` |
| Browser suite | `npm run test:e2e` |
| Production build | `npm run build` |
| Production dependency audit | `npm audit --omit=dev` |

Install Chromium with `npx playwright install chromium`, or set `E2E_CHROMIUM_PATH` and `CAPTURE_CHROMIUM_PATH` to an installed compatible executable. Socket and browser tests require local network and process access. Public Playwright tests default to port 3027. Set `E2E_BASE_URL` to use an existing server. The authenticated browser specification documents its opt-in environment and uses a dedicated local or staging project.

Database tests run the checked-in migrations in an isolated PGlite database with the necessary Auth and Storage test schema. These tests cover authorization and transaction behavior. Point the optional signup journey at a dedicated hosted Supabase staging project to exercise its identity, API and storage services together.

The public example gallery uses fictional records in `lib/marketing.ts`. Application routes obtain records from the workspace API. Keep development fixtures out of production migrations.

## Verified in this workspace

The Next.js 16 production build completed with 41 generated pages. TypeScript and ESLint passed. The non-Docker unit and integration run passed 31 tests, including migrated PostgreSQL isolation and transactions, signed webhook replay, proposal link revocation, bounded public collection, hosted-sandbox adapter behavior and a real Chromium screenshot fixture. The production dependency audit reported zero known advisories. All 20 public page, tool, metadata and account URLs in the HTTP smoke check returned 200.

Live Google OAuth, external email delivery, provider-billed measurements, Vercel Sandbox snapshot creation and Stripe-hosted checkout require dedicated staging credentials. A passing signature or adapter test does not verify a provider account.

The production preview passed 12 desktop and mobile Playwright checks. These covered public navigation, sample reports, filters, pricing, ROI, account forms, private API guards and consent/revocation UI backed by a test fixture. Two live registration-to-sharing checks were skipped because the workspace had no dedicated Supabase staging credentials.


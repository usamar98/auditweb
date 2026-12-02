# Architecture

The Next.js App Router serves marketing pages, public tools, authenticated workspaces, the administrator console and published proposals. TypeScript, React, Tailwind, Geist, Lucide, local UI primitives and React Hook Form support the browser interface.

| Boundary | Responsibility |
| --- | --- |
| Browser | Submits forms, shows analysis progress, edits concepts and proposals, and optionally records anonymous proposal interactions. |
| Web application | Verifies Supabase sessions, derives workspace ownership, validates request bodies, checks entitlements, serves published documents and handles signed Stripe events. |
| Supabase | Provides Auth, PostgreSQL, row-level policies and private object storage. SQL functions handle credit transactions, job leasing and idempotent state changes. |
| Analysis runner | Claims a bounded lease, gathers approved website observations, interprets evidence, and reports findings or a failure with the lease identifier. |
| Vercel Sandbox | Provides isolated execution for public website collection and a network-restricted browser for screenshot capture. |

## Data flow

1. Registration triggers workspace, profile, branding and balance initialization. Onboarding saves service fit and target preferences.
2. A workspace request queues an audit and reserves its credit transactionally. The worker validates the public destination, crawl permissions, content types, redirects, response size and time bounds.
3. The store preserves raw observations separately from findings, score factors, technology evidence and usage. Paid providers enrich the report when configured. Each limitation is retained.
4. Redesign specifications contain editable structured content. React renders allowlisted templates. Proposal sections reference evidence and can be reordered or disabled.
5. Publication creates a cryptographically random bearer URL and stores a hash. Public reads require both a live link and a published proposal. The workspace can revoke or rotate access.
6. Stripe Checkout handles payment. The signed webhook reconciles provider state and applies configured plan rules through the database.

## Operations

The enqueue handler schedules a bounded job after returning the queue identifier. A Vercel cron handles outstanding claims and expired leases. An hourly schedule queues due monitoring targets and processes due weekly discovery watches. Logs and optional error notifications carry event names, route templates and error digests. Diagnostic messages omit scanned page bodies, payment secrets and proposal tokens.

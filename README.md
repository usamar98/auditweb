# PitchAudit

PitchAudit is a Next.js application for agencies that turn website observations into sales proposals. Import a prospect, queue a bounded website audit, review its evidence, edit a redesign and publish a revocable proposal. Customer records live in PostgreSQL. The interactive Austin market on the public site uses explicitly labeled sample businesses.

## Run locally

Use Node 22.12 or newer and npm. Hosted Supabase supplies Auth, PostgreSQL and Storage. Vercel runs the web application, audit functions and isolated analysis sandboxes.

1. Install dependencies with `npm ci --include=dev`.
2. Select a dedicated Supabase development project. Link it with `npx supabase link --project-ref YOUR_PROJECT_REF`. Review `npx supabase db push --dry-run`, then run `npx supabase db push` against the selected project.
3. Copy `.env.example` to `.env.local`. In Supabase project settings, copy your project URL, publishable key and server secret into their corresponding fields. Keep the server credential out of version control.
4. Set both application URL variables to the web server origin. Generate distinct random values for `WORKER_API_TOKEN`, `RATE_LIMIT_SECRET` and `CRON_SECRET`. Each secret must contain at least 32 characters.
5. Start the web app with `npm run dev`. Open [the default local application](http://localhost:3000). For hosted audit execution, prepare the Vercel Sandbox snapshot and configure the variables described in the worker guide. A native Node runner is also available for local development.
6. Register using the configured Supabase email flow, finish onboarding, and submit a public website at **Dashboard → Audits → New audit**. Allow the local development origin in the hosted project’s redirect settings.

The homepage, interactive Design Studio, sample reports, pricing cards and ROI calculator run without service credentials. [Worker and Vercel Sandbox setup](worker/README.md)

## Guides

| Subject | Guide |
| --- | --- |
| Product scope, plan boundaries and integration status | [Product](PRODUCT.md) |
| Service boundaries and data flow | [Architecture](ARCHITECTURE.md) |
| Local development and tests | [Development](DEVELOPMENT.md) |
| Hosting, billing, tracking and operations | [Deployment](DEPLOYMENT.md) |
| Access control and worker threat model | [Security](SECURITY.md) |
| API contracts and database | [API](API.md) · [Database](DATABASE.md) |
| Unit economics | [Costs](COSTS.md) |
| Release verification | [Launch checklist](LAUNCH_CHECKLIST.md) · [Implementation progress](TASKS.md) |

# Launch checklist

## Application verification

- [ ] Run type checking, lint, database and worker integration tests, and production build against the release commit.
- [ ] Test email registration and confirmation, login, OAuth, reset, onboarding and deletion using a dedicated staging identity.
- [ ] Submit a public website, verify queue progress, evidence, score and credit balance, then generate a concept and proposal.
- [ ] Verify a published proposal from a separate browser session, consent to engagement events, revoke the URL and verify access has ended.
- [ ] Test a paid PDF export and compare enabled sections, screenshot, text, pricing and branding with the saved proposal.
- [ ] Confirm cross-workspace access is rejected, private media expires, logs are redacted, and anonymous limits survive restarts.

## Provider and business verification

- [ ] Set the production origin, Supabase keys, allowed redirect URLs and storage configuration. Verify backup recovery on staging.
- [ ] Deploy the isolated worker and renderer. Test a blocked destination, an expired lease and a fresh successful public audit.
- [ ] Validate current DataForSEO storage, use and redistribution rights. Set the provider agreement flag only after review.
- [ ] Exercise both PageSpeed strategies and validate structured AI output with the selected provider and model.
- [ ] Exercise both sides of the December cutoff in a test environment. Verify the $199 one-time and $199 monthly payment paths, signed webhook retries, late sessions, refunds, cancellation and balances.
- [ ] Check the portal, real email recipient, monitored support inbox, and any chosen error collector.
- [ ] Measure true costs per package and per monitor before promoting the paid plans.
- [ ] Configure entity-specific legal details, verify tax and payment account eligibility, and review retention periods.
- [ ] Install the entry-specific traffic tracker, verify optional privacy controls, and connect the correct Stripe account to TrustMRR.
- [ ] Confirm domain, TLS, Search Console verification, sitemap and canonical URLs. Promote the verified staging build and monitor its first external jobs.

# Deployment

## Database and web application

1. Create a dedicated Supabase project and a Vercel project for this repository. Select Node 22 or a newer supported LTS, the Next.js framework preset, `npm ci`, and `npm run build`.
2. Apply the five database migrations to your intended Supabase project. The database guide includes a single SQL file for fresh projects, a migration path for existing installations and queries to verify the result. [Database installation](DATABASE.md)
3. Set the Supabase Site URL to `https://auditweb-snowy.vercel.app` for the current deployment. Configure the app callbacks, Resend SMTP and the existing Google Web OAuth client using the authentication guide. It includes the values to update when the site moves to its final domain. [Resend and Google setup](AUTH-SETUP.md)
4. Add the app variables to the Vercel **Production** environment and redeploy. Use the supplied template and value guide to identify the credentials for each feature. Use a separate Supabase project and credentials for staging. [Environment variable guide](ENVIRONMENT.md) · [Environment template](.env.example)
5. Deploy the web build. Verify email sign-in, workspace isolation and the private Storage bucket on a staging project. Enable database backups and establish a retention policy for reports and screenshots before onboarding customers.
6. Provision the Vercel Sandbox snapshot used by the audit function. Supply the resulting snapshot ID to the target environment, enable the required runtime identity and run a full audit against a consenting public site. PageSpeed and AI credentials belong to trusted orchestration code. [Worker deployment and isolation](worker/README.md)
7. Set `CRON_SECRET` on Vercel. The schedules include an audit queue recovery poll, daily monitoring and a retry for optional proposal contact notifications. The minute-level recovery configuration requires a Vercel plan that supports that frequency. [Vercel cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing)

## Payments and verification

Set up Stripe in test mode first. Configure a $199 USD one-time price in STRIPE_PRICE_LIFETIME and a separate $199 USD monthly recurring price in STRIPE_PRICE_MONTHLY. If the project still points to a $99 Stripe Price, create the new monthly Price, put its `price_…` ID in the target Vercel environment and redeploy. Apply the lifetime entitlement migration before enabling checkout. The server switches offers at midnight on December 17, 2026 in Asia/Karachi (December 16 at 19:00 UTC). Keep historical price IDs configured for existing customers. Activate the billing portal with cancellation and payment-method controls. [Stripe customer portal](https://docs.stripe.com/customer-management)

Register `/api/billing/webhook` in Stripe. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment_failed and charge.refunded. Set the endpoint’s signing secret in the web environment. Replay a test event and check the payment and credit ledgers. Verify purchase, cancellation, refund, failed invoice and delayed delivery before switching keys. [Stripe webhook setup](https://docs.stripe.com/webhooks)

After the business has a verified eligible payment account, connect its dedicated Stripe revenue source through **Add startup** in TrustMRR. Use the scoped read-only verification credential requested there. PitchAudit does not store that credential. [TrustMRR verification](https://trustmrr.com/faq)

Disable plan switching to retired products in the Stripe portal. Archive any old standalone Payment Links for retired prices. Keep the portal available to existing subscribers for cancellations and payment-method updates.

## Ship or Die tracker

1. In the official entry dashboard, obtain the tracking snippet for the registered product and domain. The public event page directs entrants to install their tracker before sending traffic. [Official hackathon instructions](https://www.ship-or-die.com/100k-hackathon)
2. Copy the exact HTTPS `src` from the organizer’s script into `SHIP_OR_DIE_SCRIPT_SRC`. If it includes `data-*` attributes, copy their exact names and values into the JSON object `SHIP_OR_DIE_SCRIPT_DATA_JSON`. Leave these values unset until the entry provides them. An identifier belonging to the organizer’s own website would attribute traffic incorrectly.
3. Deploy to the registered hostname. Open **Analytics preferences** in the footer, allow the optional tracker, and check its network request and the organizer’s domain-verification status. If the supplied integration uses an inline bootstrap, additional script attributes or a separate collection origin, adapt the loader and CSP to that exact official snippet before verification.
4. Confirm the organizer accepts the consent configuration and has marked the entry’s tracker and TrustMRR connection as verified. Local tests cannot establish contest eligibility.

## Other integrations

Use the Resend key, a verified sender and a monitored contact inbox for contact delivery. Set Google Search Console verification through its provided verification string. Enable licensed discovery after confirming the provider contract covers display, storage and export for the intended fields. Review the terms, privacy and refund pages for the legal entity and jurisdictions before launch. `ERROR_MONITOR_URL` accepts a trusted HTTPS JSON event collector with an optional bearer token.

### Homepage street map

The opportunity directory includes an interactive, self-hosted Austin street map. Its five business locations are illustrative. To use native Google Maps, enable billing and **Maps JavaScript API** in Google Cloud, create a browser API key restricted to the site's HTTP referrers and that API, then set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` on Vercel and redeploy. Configure preview domains separately if needed. The app automatically uses the self-hosted map when the key is absent or Google is unavailable. [Google Maps API key setup](https://developers.google.com/maps/documentation/javascript/get-api-key)

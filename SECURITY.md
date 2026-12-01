# Security and operational boundaries

Supabase verifies account identity. Server handlers derive workspace IDs from verified users and scope every privileged lookup. PostgreSQL policies isolate tenant rows for direct authenticated reads. Privileged mutations run server-side. Administrator access requires an allowlisted UUID and administrative actions create audit records. Raw account metadata is user-editable and must never confer authority.

Proposal links carry 256 bits of randomness. The database stores token hashes, publication state and revocation markers. Keep share URLs out of external analytics, request logs and public sitemaps. Private media uses signed URLs with a limited lifetime. Links already viewed or exported can be retained by their recipients.

The collector checks DNS, ports, schemes, redirects, robots policy and resource limits. A pinned public connection prevents a second resolution from redirecting the fetch into a private network. The managed screenshot sandbox uses bounded page content, isolated networking and disabled page JavaScript. Keep Supabase, billing and provider credentials in the trusted application and orchestration environment. [Worker configuration](worker/README.md)

Worker and cron handlers require strong, separate bearer secrets. Destructive operations and private writes require verified identity and same-origin checks. Anonymous quotas use HMAC-derived buckets and a global cap. Non-Vercel deployments share a conservative quota unless an operator implements a trustworthy proxy boundary. The app serves a CSP and additional frame, referrer and MIME headers. Inline framework scripts remain permitted by the baseline CSP.

Stripe webhook signatures are verified before database operations. Customer IDs and line items are checked against configured prices. Retried events use a transactional replay ledger. Keep live charging disabled until the merchant and webhook configuration have passed provider testing.

Review provider data rights, support access, backups, recovery procedures and deletion requirements before live use. The external provider, hosting and SMTP accounts each need their own access controls.

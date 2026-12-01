# Cost worksheet

Measure actual charges in staging before committing production quotas. The following amounts are planning inputs in USD. They are neither provider quotes nor measured PitchAudit costs.

| Variable component per full package | Example allocation |
| --- | ---: |
| Vercel Sandbox compute, browser time and bounded network | $0.05 |
| AI interpretation | $0.04 |
| Screenshot storage and retrieval | $0.01 |
| Discovery share | $0.15 |
| Total assumed variable cost | $0.25 |

At the full monthly allowance this model allocates $5 per Professional account and $15 per Agency account. Annual pricing yields approximately $33.25 and $66.58 of recognized monthly revenue respectively. The illustrative remainder before fixed costs, payment processing, taxes, monitoring, support and refunds is $28.25 and $51.58. If the per-package cost triples, those remainders fall to $18.25 and $21.58. Five add-on credits consume $1.25 at the base assumption, against $49 of one-time revenue.

Replace each assumption with invoices and worker timing. Divide hosting and database fixed costs by active paying accounts, include discovery minimums and failed-job retries, then subtract processor fees and support. The break-even variable cost per package is (net monthly revenue minus other per-account costs) divided by packages actually consumed. Estimate monitoring separately using monitored domains × runs per month × cost per run.

Monitor the worker usage ledger, provider dashboards and infrastructure bills together. Include Vercel’s commercial hosting plan, Sandbox usage and snapshot storage in the business budget. Provider token and request counts represent usage units. Accounting revenue and cost require verified payments and invoices.

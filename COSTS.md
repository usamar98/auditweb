# Cost worksheet

Measure actual charges in staging before committing production quotas. The following amounts are planning inputs in USD. They are neither provider quotes nor measured PitchAudit costs.

| Variable component per full package | Example allocation |
| --- | ---: |
| Vercel Sandbox compute, browser time and bounded network | $0.05 |
| AI interpretation | $0.04 |
| Screenshot storage and retrieval | $0.01 |
| Discovery share | $0.15 |
| Total assumed variable cost | $0.25 |

Both paid offers include 60 packages per month. At full usage the assumed variable cost is $15 per active month. A $199 monthly subscription leaves $184 before processing fees, fixed costs, taxes, monitoring, support and refunds. A $199 lifetime purchase brings in revenue once. At the same usage rate, roughly 13.3 months of variable costs consume that payment.

Replace each assumption with invoices and worker timing. Divide hosting and database fixed costs by active paying accounts, include discovery minimums and failed-job retries, then subtract processor fees and support. The break-even variable cost per package is (net monthly revenue minus other per-account costs) divided by packages actually consumed. Estimate monitoring separately using monitored domains × runs per month × cost per run.

Monitor the worker usage ledger, provider dashboards and infrastructure bills together. Include Vercel’s commercial hosting plan, Sandbox usage and snapshot storage in the business budget. Provider token and request counts represent usage units. Accounting revenue and cost require verified payments and invoices.

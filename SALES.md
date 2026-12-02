# Sales workspace

## From audit to client response

1. Complete an audit for a prospect. In **Design studio**, create a concept or choose an existing one. The initial draft uses the saved business name, location, industry and audit evidence. An observed six-digit theme color supplies the accent when available.
2. Preview a service-led or inquiry-led alternative. Supply the audience, intended action or featured service if the audit does not establish them. Choose **Use in editor**, review both device widths and save. A standalone preview link shows the latest saved concept. Creating another link or choosing **Revoke preview link** invalidates the earlier one. The HTML download contains a script-free design mockup.
3. In **Proposals**, choose the audit and a service template. Expand **Edit reusable proposal templates** to save a workspace-specific scope and deliverables for future proposals. Edit this client's draft, include a prepared video if appropriate, and choose the sections they should see.
4. Paid workspaces can enable **Client response and deposit**. Review the commercial text, optionally add up to three priced packages and supply the agency's HTTPS payment destination. Keep the pricing section visible. Use an agency-owned hosted checkout appropriate to the agreed deposit.
5. Publish the proposal, then review the audience and send it using a delivery channel. Anyone holding its active public link can review the enabled commercial terms and explicitly accept or decline. A package selection is required when the offer includes packages. SiteToPitch records an immutable snapshot of the offered terms and selected package. Changes to the offered scope, prices or link require a response to the new version.
6. The owner can open **View client responses** to see the decision and the corresponding terms. Acceptance identifies the responder as the link holder. Use an independent identity check when needed and confirm deposits with the agency's payment provider.

## Outreach and privacy

Open **Outreach studio**, choose a completed audit, then select a format, service, tone and length. Supplied public evidence and the audit's validated finding priorities guide the draft. Review and edit before copying or downloading. Draft generation has no external sending side effects.

The direct proposal-email workflow checks workspace suppressions. New emails include a signed opt-out link. Its landing page requires an explicit confirmation before suppressing the mailbox. Existing pending sends keep their original Resend payload so their idempotency keys remain valid.

Optional visitor analytics count opening a redesign, viewing the pricing section, playing a prepared video and clicking a booking link. They run after the visitor grants analytics consent. A submitted acceptance or decline is an explicit business transaction and can be recorded independently of that preference.

## Operation

Apply the sales migration with the release bundle. Proposal emails also require the research suppression migration. New sales screens reuse the existing Supabase service credentials, agency access rules, storage and Resend configuration. Concept drafts and outreach can use AI-prioritized audit findings if the current audit AI provider is configured. Generating a template, a different design direction or an outreach draft incurs no additional model call. [Sales migration](supabase/migrations/20261203100200_studio_proposals.sql)

The agency supplies and manages its external deposit checkout. Before rolling back an application release, preserve proposal response records and accepted scopes for agency access. Prior versions can ignore the added tables and columns.

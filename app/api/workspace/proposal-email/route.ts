import { body, handle, ok, sameOrigin } from "@/lib/server/http";
import { getPublishedDelivery } from "@/lib/server/proposal-delivery";
import { assertEmailAllowed } from "@/lib/research/contacts-server";
import {
  proposalEmailInput,
  sendProposalEmail,
} from "@/lib/server/proposal-email";
import { limit, requireWorkspace } from "@/lib/server/session";

export function POST(request: Request) {
  return handle(async () => {
    sameOrigin(request);
    const workspace = await requireWorkspace();
    const input = proposalEmailInput.parse(await body(request, 2048));
    await limit("proposal-email:" + workspace.id, 30, 3600);
    await assertEmailAllowed(workspace.id, input.email);
    const published = await getPublishedDelivery(
      workspace.id,
      input.proposalId,
      input.shareToken,
    );
    return ok(await sendProposalEmail(workspace.id, input, published), 202);
  });
}

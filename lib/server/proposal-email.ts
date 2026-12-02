import { z } from "zod";
import { hashToken, HttpError, uuid } from "./http";
import { service } from "./session";
import { contactDigest } from "@/lib/research/contacts-server";
import { optOutToken } from "@/lib/sales/opt-out";

export const proposalEmailInput = z.object({
  proposalId: uuid.toLowerCase(),
  shareToken: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
  email: z.string().trim().max(254).email().toLowerCase(),
  consent: z.literal(true, {
    error: "Confirm that the recipient requested the proposal or opted in.",
  }),
  requestId: uuid.toLowerCase(),
});

type Input = z.infer<typeof proposalEmailInput>;
type Receipt = {
  fingerprint: string;
  created_at: string;
  accepted_at: string | null;
  message_version: number;
};
const columns = "fingerprint,created_at,accepted_at,message_version";
const uncertain = "Email acceptance is unconfirmed. Retry the same request.";

function receiptError(code?: string) {
  return new HttpError(
    503,
    code === "PGRST205" || code === "42P01"
      ? "Apply the proposal email database upgrade to enable sending."
      : "The email request could not be confirmed. Retry the same request.",
  );
}

async function reserve(workspaceId: string, input: Input, fingerprint: string) {
  const db = service();
  const receipts = db.from("proposal_email_requests");
  const inserted = await receipts
    .insert({
      workspace_id: workspaceId,
      proposal_id: input.proposalId,
      request_id: input.requestId,
      fingerprint,
      consent_version: "requested-proposal-v1",
    })
    .select(columns)
    .single<Receipt>();
  if (inserted.data) return inserted.data;
  if (inserted.error?.code !== "23505")
    throw receiptError(inserted.error?.code);

  // Both keys are unique. Check the client's key first so it cannot be reused for another recipient.
  const previous = await receipts
    .select(columns)
    .eq("workspace_id", workspaceId)
    .eq("request_id", input.requestId)
    .maybeSingle<Receipt>();
  if (previous.error) throw receiptError(previous.error.code);
  if (previous.data) {
    if (previous.data.fingerprint !== fingerprint)
      throw new HttpError(
        409,
        "This email request belongs to a different delivery.",
      );
    return previous.data;
  }
  const repeated = await receipts
    .select(columns)
    .eq("workspace_id", workspaceId)
    .eq("fingerprint", fingerprint)
    .single<Receipt>();
  if (repeated.error || !repeated.data)
    throw receiptError(repeated.error?.code);
  return repeated.data;
}

export async function sendProposalEmail(
  workspaceId: string,
  input: Input,
  published: { url: string },
) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from)
    throw new HttpError(
      503,
      "Configure Resend and a verified sender address for proposal email.",
    );

  const fingerprint = hashToken(
    JSON.stringify([
      workspaceId,
      input.proposalId,
      input.shareToken,
      input.email,
    ]),
  );
  const receipt = await reserve(workspaceId, input, fingerprint);
  if (receipt.accepted_at)
    return { status: "accepted", previouslyAccepted: true } as const;
  // Resend retains provider keys for 24 hours. Leave a margin for network delays and clock differences.
  if (Date.now() - Date.parse(receipt.created_at) >= 23 * 60 * 60 * 1000)
    throw new HttpError(
      409,
      "This earlier email request is unconfirmed. Check Resend activity before publishing a new link to send again.",
    );

  const optOut =
    receipt.message_version === 2
      ? "\n\nStop proposal emails from this agency: " +
        new URL(
          "/api/sales/unsubscribe/" +
            optOutToken(
              workspaceId,
              contactDigest(workspaceId, "email", input.email),
            ),
          published.url,
        ).href
      : "";
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "proposal/v1/" + fingerprint,
      },
      body: JSON.stringify({
        from,
        to: [input.email],
        subject: "Your requested proposal",
        text:
          "Your proposal is ready to view on SiteToPitch.\n\n" +
          published.url +
          "\n\nYou received this email because the sender confirmed you asked for this proposal or agreed to receive it." +
          optOut,
      }),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
      cache: "no-store",
    });
  } catch {
    throw new HttpError(503, uncertain);
  }
  if (response.status === 401 || response.status === 403)
    throw new HttpError(
      503,
      "Check the Resend sending key and verified sender domain.",
    );
  if (response.status === 429)
    throw new HttpError(
      429,
      "Resend reached its sending limit. Retry the same request later.",
    );
  if (!response.ok) {
    if (response.status === 409 || response.status >= 500)
      throw new HttpError(503, uncertain);
    throw new HttpError(
      422,
      "Resend declined the email. Check the recipient, verified sender, and Resend activity.",
    );
  }
  const result = await response.json().catch(() => null);
  if (!result || typeof result.id !== "string" || !result.id)
    throw new HttpError(503, uncertain);

  const recorded = await service()
    .from("proposal_email_requests")
    .update({ accepted_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("fingerprint", fingerprint)
    .select("accepted_at")
    .single();
  if (recorded.error || !recorded.data)
    throw receiptError(recorded.error?.code);
  return { status: "accepted", previouslyAccepted: false } as const;
}

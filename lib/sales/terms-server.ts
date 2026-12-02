import { z } from "zod";
import { urlField, uuid, HttpError, hashToken } from "@/lib/server/http";
import { checked, service } from "@/lib/server/session";
import type { OfferView } from "./types";

const depositLink = z
  .string()
  .trim()
  .regex(/^https:\/\//i, "Enter a full HTTPS payment link.")
  .pipe(urlField);
export const salesTermsInput = z
  .object({
    id: uuid,
    enabled: z.boolean(),
    reviewed: z.literal(true),
    terms: z.string().trim().min(1).max(6000),
    packages: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(64),
            scope: z.string().trim().min(1).max(1200),
            price: z.number().finite().min(0).max(1e10).multipleOf(0.01),
          })
          .strict(),
      )
      .max(3)
      .refine(
        (ps) => new Set(ps.map((p) => p.name.toLowerCase())).size === ps.length,
        "Use distinct package names.",
      ),
    depositUrl: depositLink.nullable(),
  })
  .strict();

export async function readOffer(
  wid: string,
  pid: string,
  token: string,
): Promise<OfferView | null> {
  return checked(
    await service().rpc("proposal_offer_state", {
      wid,
      pid,
      share_digest: hashToken(token),
    }),
  );
}
export async function recordResponse(
  wid: string,
  pid: string,
  token: string,
  revision: string,
  decision: string,
  packageName: string | null,
) {
  const result = await service().rpc("respond_to_proposal", {
    wid,
    pid,
    share_digest: hashToken(token),
    expected_revision: revision,
    response: decision,
    selection: packageName,
  });
  if (result.error?.message === "Offer changed")
    throw new HttpError(
      409,
      "The proposal has changed. Reload and review the latest terms.",
    );
  if (result.error?.message === "Response already recorded")
    throw new HttpError(
      409,
      "A response has already been recorded for this version. Reload the proposal.",
    );
  if (result.error?.message === "Select a current package")
    throw new HttpError(400, "Choose a package in the current offer.");
  return checked(result) as OfferView;
}

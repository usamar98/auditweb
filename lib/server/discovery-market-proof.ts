import { createHmac, timingSafeEqual } from "node:crypto";
import { opportunitySchema, type Opportunity } from "../discovery/types";
import { HttpError } from "./http";

// Parsing into the shared schema constructs a deterministic JSON shape, including
// after a JSONB round trip. Only provider observations are part of the payload.
export function opportunitySnapshot(value: unknown): Opportunity {
  const snapshot = opportunitySchema.parse(value);
  const clean: Opportunity = { ...snapshot };
  delete clean.saveToken;
  return clean;
}

function signature(wid: string, timestamp: string, snapshot: Opportunity) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key)
    throw new HttpError(503, "The workspace database needs configuration.");
  return createHmac("sha256", key)
    .update(JSON.stringify(["discovery/v1", wid, timestamp, snapshot]))
    .digest("base64url");
}

export function issueOpportunity(wid: string, value: Opportunity): Opportunity {
  const snapshot = opportunitySnapshot(value);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return {
    ...snapshot,
    saveToken: timestamp + "." + signature(wid, timestamp, snapshot),
  };
}

export function verifiedOpportunity(
  wid: string,
  value: unknown,
  token: string,
): Opportunity {
  const snapshot = opportunitySnapshot(value);
  const match = /^(\d{1,12})\.([\w-]{43})$/.exec(token);
  if (match) {
    const age = Math.floor(Date.now() / 1000) - Number(match[1]);
    const expected = signature(wid, match[1], snapshot);
    if (
      age >= 0 &&
      age < 7 * 86400 &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(match[2]))
    )
      return snapshot;
  }
  throw new HttpError(
    400,
    "Refresh the opportunity before saving its evidence.",
  );
}

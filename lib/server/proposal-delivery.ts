import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { appUrl, hashToken, HttpError, newToken } from "./http";
import { checked, service } from "./session";

const tokenFormat = /^[A-Za-z0-9_-]{43}$/;
const shareUrl = (token: string) => appUrl() + "/p/" + token;

function recoveryKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret)
    throw new HttpError(503, "The workspace database needs configuration.");
  return createHmac("sha256", secret)
    .update("sitetopitch/proposal-link-recovery/v1")
    .digest();
}

export function sealShareToken(wid: string, id: string, token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", recoveryKey(), iv);
  cipher.setAAD(Buffer.from(wid.toLowerCase() + "/" + id.toLowerCase()));
  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    encrypted.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
  ].join(".");
}

export function openShareToken(
  wid: string,
  id: string,
  envelope: unknown,
  expectedHash: string,
) {
  if (typeof envelope !== "string") return null;
  const match = /^v1\.([\w-]{16})\.([\w-]{58})\.([\w-]{22})$/.exec(envelope);
  if (!match) return null;
  try {
    const cipher = createDecipheriv(
      "aes-256-gcm",
      recoveryKey(),
      Buffer.from(match[1], "base64url"),
    );
    cipher.setAAD(Buffer.from(wid.toLowerCase() + "/" + id.toLowerCase()));
    cipher.setAuthTag(Buffer.from(match[3], "base64url"));
    const token = Buffer.concat([
      cipher.update(Buffer.from(match[2], "base64url")),
      cipher.final(),
    ]).toString("utf8");
    return tokenFormat.test(token) && hashToken(token) === expectedHash
      ? token
      : null;
  } catch {
    // An owner with the original URL can restore it after a service key rotation.
    return null;
  }
}

export async function ownerProposalShareUrl(wid: string, id: string) {
  const result = await service()
    .from("proposal_share_links")
    .select("token_hash,owner_token_ciphertext")
    .eq("workspace_id", wid)
    .eq("proposal_id", id)
    .is("revoked_at", null)
    .maybeSingle();
  if (result.error?.code === "42703" || result.error?.code === "PGRST204")
    return null;
  const row = checked(result);
  const token =
    row && openShareToken(wid, id, row.owner_token_ciphertext, row.token_hash);
  return token ? shareUrl(token) : null;
}

export async function changeProposalLink(
  wid: string,
  id: string,
  publish: boolean,
) {
  const token = publish ? newToken() : null;
  const args = { wid, pid: id, token: token ? hashToken(token) : null };
  const db = service();
  const result = await db.rpc("set_proposal_delivery_link", {
    ...args,
    envelope: token ? sealShareToken(wid, id, token) : null,
  });
  // Keep existing publishing and revocation available during a staged SQL upgrade.
  if (result.error?.code === "PGRST202")
    checked(await db.rpc("share_proposal", args));
  else checked(result);
  return {
    id,
    token,
    url: token ? shareUrl(token) : null,
    recoverable: result.error?.code !== "PGRST202",
  };
}

export async function getPublishedDelivery(
  wid: string,
  proposalId: string,
  shareToken: string,
) {
  const unavailable = () =>
    new HttpError(
      409,
      "This proposal link is no longer active. Reopen the proposal to use its current link.",
    );
  if (!tokenFormat.test(shareToken)) throw unavailable();
  const db = service();
  const row = checked(
    await db
      .from("proposal_share_links")
      .select("proposal_id,proposals!inner(title,status,workspace_id)")
      .eq("workspace_id", wid)
      .eq("proposal_id", proposalId)
      .eq("token_hash", hashToken(shareToken))
      .is("revoked_at", null)
      .eq("proposals.workspace_id", wid)
      .eq("proposals.status", "published")
      .maybeSingle(),
  );
  if (!row) throw unavailable();
  const proposal = Array.isArray(row.proposals)
    ? row.proposals[0]
    : row.proposals;
  if (!proposal || proposal.status !== "published") throw unavailable();
  const brand = checked(
    await db
      .from("agency_branding")
      .select("name")
      .eq("workspace_id", wid)
      .maybeSingle(),
  );
  return {
    title: String(proposal.title),
    url: shareUrl(shareToken),
    agencyName: String(brand?.name || "SiteToPitch"),
  };
}

export async function restoreProposalLink(
  wid: string,
  id: string,
  token: string,
) {
  const { url } = await getPublishedDelivery(wid, id, token);
  const result = await service()
    .from("proposal_share_links")
    .update({ owner_token_ciphertext: sealShareToken(wid, id, token) })
    .eq("workspace_id", wid)
    .eq("proposal_id", id)
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .select("proposal_id")
    .maybeSingle();
  if (result.error?.code === "42703" || result.error?.code === "PGRST204")
    throw new HttpError(
      503,
      "Apply the proposal delivery SQL upgrade to restore a saved link.",
    );
  if (!checked(result))
    throw new HttpError(
      409,
      "This proposal link has changed. Reopen the proposal.",
    );
  return { url };
}

import type { LeadContact, Opportunity } from "../discovery/types";
import { whatsappLink } from "../discovery/lead";
import { contactDigest } from "../research/contacts-server";
import { checked, service } from "./session";

export const contactItems = (wid: string, contacts: LeadContact[]) =>
  contacts.map((c) => ({ ...c, digest: contactDigest(wid, c.kind, c.value) }));

// Saved contacts belong to the suppressible contact store, never a listing snapshot.
export function listingRecord(row: Opportunity): Opportunity {
  const copy = { ...row };
  delete copy.contacts;
  if (
    copy.socialUrl &&
    (whatsappLink(copy.socialUrl) ||
      row.contacts?.some((c) => c.value === copy.socialUrl))
  )
    copy.socialUrl = null;
  return copy;
}

export async function visibleContacts(wid: string, rows: Opportunity[]) {
  const digests = [
    ...new Set(
      rows.flatMap((row) =>
        contactItems(wid, row.contacts ?? []).map((c) => c.digest),
      ),
    ),
  ];
  if (!digests.length) return rows;
  const db = service();
  const blocked = new Set<string>();
  // Bound the size of each PostgREST query, even for a full market of 30 results.
  for (let i = 0; i < digests.length; i += 60) {
    const result = await db
      .from("research_suppressions")
      .select("digest")
      .eq("workspace_id", wid)
      .in("digest", digests.slice(i, i + 60));
    if (result.error) return rows.map(listingRecord);
    for (const item of checked(result)) blocked.add(item.digest);
  }
  return rows.map((row) => {
    const clean = { ...row };
    if (clean.contacts)
      clean.contacts = clean.contacts.filter(
        (c) => !blocked.has(contactDigest(wid, c.kind, c.value)),
      );
    if (
      clean.socialUrl &&
      blocked.has(
        contactDigest(
          wid,
          "social",
          whatsappLink(clean.socialUrl) ?? clean.socialUrl,
        ),
      )
    )
      clean.socialUrl = null;
    return clean;
  });
}

export async function savedLeadContacts(wid: string, ids: string[]) {
  const byProspect: Record<string, LeadContact[]> = {};
  if (!ids.length) return byProspect;
  const result = await service()
    .from("prospect_contacts")
    .select("prospect_id,kind,value,source_url,observed_at,verification")
    .eq("workspace_id", wid)
    .in("prospect_id", ids)
    .in("kind", ["email", "phone", "contact_page", "social"])
    .order("observed_at", { ascending: false })
    .limit(1000);
  if (["42P01", "PGRST205"].includes(result.error?.code ?? ""))
    return byProspect;
  for (const { prospect_id, ...contact } of checked(result) ?? []) {
    (byProspect[prospect_id] ??= []).push(contact as LeadContact);
  }
  return byProspect;
}

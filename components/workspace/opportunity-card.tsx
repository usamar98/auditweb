"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  MapPin,
  Mail,
  Phone,
  MessageCircle,
  Globe,
} from "lucide-react";
import type { Opportunity, LeadContact } from "@/lib/discovery/types";
import {
  contactChannel,
  mapsLink,
  leadAdvice,
  whatsappLink,
} from "@/lib/discovery/lead";
import { QuickPitch } from "./quick-pitch";
import type { Prospect, ProspectSignals } from "./types";
import { action, api, dateLabel, safeHttp } from "./client";

import { useTask } from "./ui";

const presence = {
  not_listed: "No website listed",
  social_only: "Social profile only",
  website: "Website listed",
};
const priorities = {
  high: "High priority",
  medium: "Medium priority",
  review: "Review first",
};

export function Attribution({ sources }: { sources: string[] }) {
  const map = sources.includes("openstreetmap");
  const places = sources.includes("overture");
  if (!map && !places) return null;
  return (
    <div className="dc-credits">
      {map && (
        <a
          className="dc-attribution"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      )}
      {places && (
        <a
          className="dc-attribution"
          href="https://docs.overturemaps.org/attribution/#places"
          target="_blank"
          rel="noreferrer"
        >
          Overture Maps Foundation and its Places contributors
        </a>
      )}
      <a
        className="dc-attribution"
        href="https://www.geonames.org/"
        target="_blank"
        rel="noreferrer"
      >
        City locations by GeoNames
      </a>
    </div>
  );
}

function ContactRow({ contact }: { contact: LeadContact }) {
  const { value, source_url, observed_at } = contact;
  const channel = contactChannel(contact);
  const Icon =
    channel === "email"
      ? Mail
      : channel === "phone"
        ? Phone
        : channel === "whatsapp"
          ? MessageCircle
          : Globe;
  const href =
    channel === "email"
      ? "mailto:" + encodeURIComponent(value).replace("%40", "@")
      : channel === "phone"
        ? "tel:" + value.replace(/[^+0-9]/g, "")
        : channel === "whatsapp"
          ? whatsappLink(value)
          : safeHttp(value);
  return (
    <li>
      <a
        href={href}
        target={
          channel === "phone" || channel === "email" ? undefined : "_blank"
        }
        rel="noreferrer"
      >
        <Icon size={14} aria-hidden="true" />
        {channel === "whatsapp"
          ? "WhatsApp · +" + whatsappLink(value)?.split("/").pop()
          : channel === "contact_page"
            ? "Contact page"
            : channel === "social"
              ? "Business profile"
              : value}
      </a>
      <a
        className="dc-contact-source"
        href={safeHttp(source_url)}
        title={contact.verification + " · " + dateLabel(observed_at)}
        target="_blank"
        rel="noreferrer"
      >
        Contact source <ArrowUpRight size={12} />
      </a>
    </li>
  );
}

export function OpportunityCard({
  item,
  saved,
  profile,
  canSave,
  contacts,
  prior,
  selected,
  onSelect,
  onChange,
}: {
  item: Opportunity;
  profile?: Prospect;
  saved?: { prospectId: string | null; url?: string | null };
  canSave: boolean;
  contacts: LeadContact[];
  prior?: ProspectSignals;
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
  onChange: () => void;
}) {
  const task = useTask();
  const changed = saved?.url !== undefined && saved.url !== item.url;
  const website = item.url || (!changed && profile?.url) || null;
  const advice =
    website && !item.url
      ? {
          service: "Website redesign" as const,
          reason: "Use the verified website from this prospect’s profile.",
        }
      : leadAdvice(item, prior);
  const link =
    website ||
    (item.socialUrl && !whatsappLink(item.socialUrl) ? item.socialUrl : null);
  const channels = contacts.filter(
    (c) => c.kind !== "social" || c.value !== link,
  );
  const remove = Boolean(saved) && !changed;
  const facts = (
    <ul className="dc-evidence" aria-label="Business evidence">
      {item.evidence.map((fact, index) => (
        <li key={fact.label + index}>
          <strong>{fact.label}</strong> {fact.detail}{" "}
          <a href={safeHttp(fact.url)} target="_blank" rel="noreferrer">
            Source <ArrowUpRight size={12} />
          </a>
          <small> · {dateLabel(fact.checkedAt)}</small>
        </li>
      ))}
    </ul>
  );
  return (
    <article className="dc-card" data-selected={selected}>
      <div className="dc-card-header">
        <div>
          <div className="dc-presence">
            {onSelect && (
              <input
                type="checkbox"
                aria-label={"Select " + item.name}
                checked={selected}
                onChange={(e) => onSelect(e.target.checked)}
              />
            )}
            {presence[item.websiteStatus]}
          </div>
          <h3>{item.name}</h3>
          <p className="dc-place">
            <MapPin size={14} aria-hidden="true" />
            {item.location} · {item.industry}
            {typeof item.distanceKm === "number" &&
              ` · ${item.distanceKm.toLocaleString("en", { maximumFractionDigits: 1 })} km from city centre`}
          </p>
        </div>
        <span className="dc-priority" data-level={item.priority}>
          {priorities[item.priority]}
        </span>
      </div>
      <div className="dc-links">
        <a href={mapsLink(item)} target="_blank" rel="noreferrer">
          Google Maps <ArrowUpRight size={13} />
        </a>
        {link && (
          <a href={safeHttp(link)} target="_blank" rel="noreferrer">
            {website ? "Visit website" : "Visit social profile"}{" "}
            <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      <div className="dc-suggestion">
        <strong>
          {item.priority === "review" && !item.pageSignals ? "Consider " : ""}
          {advice.service}
        </strong>
        <p>{advice.reason}</p>
      </div>
      {channels.length ? (
        <ul className="dc-contacts" aria-label="Public business contacts">
          {channels.map((c) => (
            <ContactRow contact={c} key={c.kind + c.value} />
          ))}
        </ul>
      ) : (
        <p className="wk-note">
          {website && !item.pageSignals
            ? "No website contact details available yet."
            : "No direct contact found in the checked sources."}
        </p>
      )}
      {website && !channels.some((c) => c.kind === "email") && (
        <button
          className="wk-text-link dc-check"
          disabled={!canSave || task.busy}
          onClick={() =>
            task.run(async () => {
              let pid = saved?.prospectId;
              if (!pid || changed) {
                pid = (
                  await action<{ prospectId: string | null }>(
                    "save-opportunity",
                    { opportunity: item },
                  )
                ).prospectId;
                onChange();
              }
              if (!pid)
                throw new Error(
                  "Open the saved prospect to check their website.",
                );
              const result = await api<{ count: number }>(
                "/api/research/" + pid,
                { action: "enrich" },
              );
              onChange();
              return result.count
                ? "Public contacts updated."
                : "No additional contacts found.";
            })
          }
        >
          {task.busy
            ? "Working…"
            : (saved?.prospectId && !changed
                ? "Check website contacts"
                : "Save & check website contacts") + " · 1 contact check"}
        </button>
      )}

      {item.pageSignals && (
        <p className="wk-note">
          Homepage checked ·{" "}
          {item.pageSignals.technologies.join(", ") || "Platform unknown"} ·{" "}
          {item.pageSignals.contact
            ? "Inquiry path observed"
            : "No inquiry path in sampled HTML"}
        </p>
      )}
      {item.evidence.length > 1 && (
        <div className="dc-evidence-bar">
          <a href={safeHttp(item.sourceUrl)} target="_blank" rel="noreferrer">
            Listing source <ArrowUpRight size={12} />
          </a>
          <small>Checked {dateLabel(item.checkedAt)}</small>
        </div>
      )}
      {item.evidence.length === 1 ? (
        facts
      ) : (
        <details className="dc-observations">
          <summary>{item.evidence.length} observations</summary>
          {facts}
        </details>
      )}
      <div className="dc-card-foot">
        <div className="wk-inline">
          {saved && !saved.prospectId && !changed && (
            <button
              className="wk-text-link"
              disabled={task.busy || !canSave}
              onClick={() =>
                task.run(async () => {
                  const result = await action<{ prospectId: string | null }>(
                    "save-opportunity",
                    { opportunity: item },
                  );
                  if (!result.prospectId)
                    await api("/api/research", {
                      action: "research-saved",
                      listing: item.id,
                    });
                  onChange();
                  return "Added to your pipeline.";
                })
              }
            >
              Add to pipeline
            </button>
          )}
          {saved?.prospectId && (
            <Link
              className="wk-text-link"
              href={"/dashboard/prospects/" + saved.prospectId}
            >
              Research business
            </Link>
          )}
          {saved?.prospectId && item.url && !changed && (
            <Link
              className="wk-text-link"
              href={
                "/dashboard/audits/new?" +
                new URLSearchParams({
                  prospect: saved.prospectId,
                  name: item.name,
                })
              }
            >
              Review audit · 1 credit
            </Link>
          )}
        </div>
        <div className="wk-inline">
          <button
            className="wk-secondary"
            disabled={task.busy || !canSave}
            aria-label={
              (changed
                ? "Update saved lead: "
                : remove
                  ? "Remove from shortlist: "
                  : "Save lead: ") + item.name
            }
            onClick={() =>
              task.run(async () => {
                if (remove) await action("unsave-opportunity", { id: item.id });
                else {
                  const result = await action<{ prospectId?: string }>(
                    "save-opportunity",
                    { opportunity: item },
                  );
                  if (!result.prospectId && !item.url) {
                    onChange();
                    return "Added to your shortlist.";
                  }
                }
                onChange();
                if (changed) return "Updated the website on your saved lead.";
                return remove
                  ? "Removed from your shortlist."
                  : "Saved to your shortlist and pipeline.";
              })
            }
          >
            {saved ? <Check size={14} /> : <Bookmark size={14} />}
            {changed
              ? "Update saved lead"
              : remove
                ? "Saved · remove"
                : "Save lead"}
          </button>
          <QuickPitch
            name={item.name}
            website={website}
            prospectId={changed ? null : saved?.prospectId}
            opportunity={item}
            recommendation={advice.service}
            reason={advice.reason}
            disabled={task.busy || !canSave}
          />
        </div>
      </div>
      {task.feedback}
    </article>
  );
}

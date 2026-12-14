"use client";

import { useLeadResearch } from "./lead-research";
import {
  LeadPreview,
  useLeadRouter,
  LeadLink as Link,
} from "./lead-navigation";
import { useContext, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CircleHelp,
  MapPin,
  Mail,
  Phone,
  MessageCircle,
  Globe,
} from "lucide-react";
import type {
  Opportunity,
  LeadContact,
  WebsiteSuggestion,
} from "@/lib/discovery/types";
import {
  contactChannel,
  mapsLink,
  leadAdvice,
  leadPresence,
  listingPoint,
  multiplePhones,
  presenceLabels,
  searchWebsiteLink,
  whatsappLink,
} from "@/lib/discovery/lead";
import { QuickPitch } from "./quick-pitch";
import type { ProspectSignals } from "./types";
import { action, api, dateLabel, safeHttp } from "./client";

import { useWorkspace } from "./shell";
import { useTask } from "./ui";

const priorities = {
  high: "High priority",
  medium: "Medium priority",
  review: "Review first",
};

export function Attribution({ sources }: { sources: string[] }) {
  const map = sources.includes("openstreetmap");
  const places = sources.includes("overture");
  const registers = [
    [
      "denue",
      "Fuente: INEGI, DENUE",
      "https://www.inegi.org.mx/app/mapa/denue/",
    ],
    [
      "cnpj",
      "Receita Federal · CNPJ via Minha Receita",
      "https://docs.minhareceita.org/",
    ],
    [
      "sirene",
      "INSEE · Sirene via Recherche d’entreprises",
      "https://www.data.gouv.fr/dataservices/api-recherche-dentreprises",
    ],
  ].filter(([source]) => sources.includes(source));
  if (!map && !places && !registers.length) return null;
  return (
    <div className="dc-credits">
      {registers.map(([source, label, href]) => (
        <a
          key={source}
          className="dc-attribution"
          href={href}
          target="_blank"
          rel="noreferrer"
        >
          {label}
        </a>
      ))}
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
        {contact.verification?.includes("Google Maps")
          ? "Google Maps source"
          : "Contact source"}{" "}
        <ArrowUpRight size={12} />
      </a>
    </li>
  );
}

export function OpportunityCard({
  item,
  related,
  suggestedWebsite,
  saved,
  presence,
  canSave,
  contacts,
  prior,
  selected,
  onSelect,
  onChange,
}: {
  item: Opportunity;
  related?: ReactNode;
  suggestedWebsite?: WebsiteSuggestion;
  presence: ReturnType<typeof leadPresence>;
  saved?: { prospectId: string | null; url?: string | null };
  canSave: boolean;
  contacts: LeadContact[];
  prior?: ProspectSignals;
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
  onChange: () => void;
}) {
  const task = useTask();
  const research = useLeadResearch();
  const { data } = useWorkspace();
  const preview = useContext(LeadPreview);
  const router = useLeadRouter();
  const existingPitch =
    saved?.prospectId && !presence.changed
      ? data.proposals?.find((p) => p.prospect_id === saved.prospectId)
      : undefined;
  function savedProfile(id: string) {
    if (!preview) router.replace("/dashboard/prospects/" + id);
  }
  const { website, changed, priority, status } = presence;
  const [suggestion, setSuggestion] = useState<WebsiteSuggestion | null>(
    suggestedWebsite ?? null,
  );
  const [address, setAddress] = useState(suggestedWebsite?.website ?? "");
  const usingSavedWebsite = !!website && website !== item.url;
  const advice: ReturnType<typeof leadAdvice> = usingSavedWebsite
    ? {
        reason:
          item.googleMaps?.addedWebsite && item.url
            ? "Google Maps lists " +
              new URL(item.url).hostname +
              ". This lead keeps your saved website."
            : "The saved prospect has a website. Review it before choosing a service.",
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
          <strong>
            {fact.label === "No website listed"
              ? "Website missing from directory"
              : fact.label === "Social profile only"
                ? "Social profile listed"
                : fact.label}
          </strong>{" "}
          {fact.detail}{" "}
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
          <div className="dc-presence" data-status={status}>
            {onSelect && (
              <input
                type="checkbox"
                aria-label={"Select " + item.name}
                checked={selected}
                onChange={(e) => onSelect(e.target.checked)}
              />
            )}
            {status === "not_listed" && (
              <CircleHelp size={14} aria-hidden="true" />
            )}
            {item.googleMaps?.addedWebsite && !usingSavedWebsite
              ? "Website from Google Maps"
              : presenceLabels[status]}
          </div>
          <h3>
            {saved?.prospectId ? (
              <Link href={"/dashboard/prospects/" + saved.prospectId}>
                {item.name}
              </Link>
            ) : preview ? (
              <button
                type="button"
                className="ld-card-name"
                onClick={() =>
                  preview(
                    <OpportunityCard
                      item={item}
                      related={related}
                      suggestedWebsite={suggestion ?? undefined}
                      saved={saved}
                      presence={presence}
                      canSave={canSave}
                      contacts={contacts}
                      prior={prior}
                      onChange={onChange}
                    />,
                  )
                }
              >
                {item.name}
              </button>
            ) : (
              item.name
            )}
          </h3>
          <p className="dc-place">
            <MapPin size={14} aria-hidden="true" />
            {item.location} · {item.industry}
            {typeof item.distanceKm === "number" &&
              ` · ${item.distanceKm.toLocaleString("en", { maximumFractionDigits: 1 })} km from city centre`}
          </p>
        </div>
        <span className="dc-priority" data-level={priority}>
          {priorities[priority]}
        </span>
      </div>
      <div className="dc-links">
        <a href={safeHttp(mapsLink(item))} target="_blank" rel="noreferrer">
          {item.googleMaps ? "Google Maps match" : "Google Maps"}{" "}
          <ArrowUpRight size={13} />
        </a>
        {!website && (
          <a href={searchWebsiteLink(item)} target="_blank" rel="noreferrer">
            Search the web <ArrowUpRight size={13} />
          </a>
        )}
        {link && (
          <a href={safeHttp(link)} target="_blank" rel="noreferrer">
            {website
              ? !usingSavedWebsite
                ? "Visit website"
                : "Visit " + new URL(website).hostname
              : "Visit social profile"}{" "}
            <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      {related}
      <div className="dc-suggestion">
        <strong>
          {advice.service && priority === "review" && !item.pageSignals
            ? "Consider "
            : ""}
          {advice.service ||
            (website
              ? "Review the saved website"
              : "Check for an existing website")}
        </strong>
        <p>{advice.reason}</p>
        {!website && (
          <details className="dc-site-check">
            <summary>
              {suggestion
                ? "Review possible website · " +
                  new URL(suggestion.website).hostname
                : "Find or add website"}
            </summary>
            {!suggestion && item.market && listingPoint(item) && (
              <button
                className="wk-secondary"
                type="button"
                disabled={!canSave || task.busy}
                onClick={() =>
                  task.run(async () => {
                    const result = await action<{
                      suggestion: WebsiteSuggestion | null;
                      provider: string;
                    }>("find-lead-website", { opportunity: item });
                    const provider =
                      result.provider === "openstreetmap"
                        ? "OpenStreetMap"
                        : "the licensed directory";
                    if (!result.suggestion)
                      return (
                        "No unique match in " +
                        provider +
                        ". A website may still exist. Check Google Maps or search the web."
                      );
                    setSuggestion(result.suggestion);
                    setAddress(result.suggestion.website);
                  })
                }
              >
                {task.busy ? "Working…" : "Check another directory · 1 search"}
              </button>
            )}
            {suggestion && (
              <div role="status" className="dc-site-match">
                <strong>Possible match · {suggestion.name}</strong>
                <p>{suggestion.location}</p>
                <div className="dc-links">
                  <a
                    href={safeHttp(suggestion.website)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Review website ↗
                  </a>
                  <a
                    href={safeHttp(suggestion.sourceUrl)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {suggestion.sourceUrl.startsWith(
                      "https://www.openstreetmap.org/",
                    )
                      ? "© OpenStreetMap contributors"
                      : "Check source"}{" "}
                    ↗
                  </a>
                </div>
                {suggestion.phoneConflict && (
                  <p>
                    The listed phone numbers differ. Confirm the business and
                    address before saving.
                  </p>
                )}
              </div>
            )}
            <form
              className="wk-form"
              onSubmit={(e) => {
                e.preventDefault();
                void task.run(async () => {
                  const savedSite = await action<{ prospectId: string }>(
                    "save-lead-website",
                    {
                      ...(saved?.prospectId
                        ? { prospectId: saved.prospectId }
                        : { opportunity: item }),
                      url: address.trim(),
                    },
                  );
                  const outcome = await research.check(savedSite.prospectId);
                  setAddress("");
                  setSuggestion(null);
                  onChange();
                  if (savedSite.prospectId) savedProfile(savedSite.prospectId);
                  return "Website saved to the prospect. " + outcome;
                });
              }}
            >
              <label className="wk-field">
                Business website
                <input
                  inputMode="url"
                  type="text"
                  value={address}
                  placeholder="example.com"
                  required
                  maxLength={2048}
                  disabled={task.busy}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </label>
              <small>
                Confirm this is {item.name}’s own site.{" "}
                {!saved?.prospectId &&
                  "This also saves the lead to your pipeline."}
              </small>
              <button
                className="wk-secondary"
                disabled={!canSave || task.busy || !address.trim()}
                type="submit"
              >
                Save website
              </button>
            </form>
          </details>
        )}
      </div>
      {multiplePhones(channels) && (
        <p className="wk-note">
          Multiple phone numbers found. Compare the sources before contacting
          this business.
        </p>
      )}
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
      {website &&
        (!research.enabled || (saved?.prospectId && !changed)) &&
        !channels.some((c) => c.kind === "email") && (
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
                savedProfile(pid);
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

      {item.pageSignals && !usingSavedWebsite && (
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
              Open lead
            </Link>
          )}
          {saved?.prospectId && website && !changed && (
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
                let outcome = "";
                if (remove) await action("unsave-opportunity", { id: item.id });
                else {
                  const result = await action<{ prospectId?: string }>(
                    "save-opportunity",
                    { opportunity: item },
                  );
                  if (
                    result.prospectId &&
                    website &&
                    !channels.some((c) => c.kind === "email")
                  )
                    outcome = await research.check(result.prospectId);
                  if (result.prospectId) savedProfile(result.prospectId);
                  if (!result.prospectId && !item.url) {
                    onChange();
                    return "Added to your shortlist.";
                  }
                }
                onChange();
                if (changed)
                  return "Updated the website on your saved lead. " + outcome;
                return remove
                  ? "Removed from your shortlist."
                  : "Saved to your shortlist and pipeline. " + outcome;
              })
            }
          >
            {task.busy ? (
              "Working…"
            ) : saved ? (
              <Check size={14} />
            ) : (
              <Bookmark size={14} />
            )}
            {task.busy
              ? null
              : changed
                ? "Update saved lead"
                : remove
                  ? "Saved · remove"
                  : "Save lead"}
          </button>
          {existingPitch ? (
            <Link
              className="wk-primary"
              href={"/dashboard/proposals/" + existingPitch.id}
            >
              Open pitch
            </Link>
          ) : (
            <QuickPitch
              name={item.name}
              website={website}
              prospectId={changed ? null : saved?.prospectId}
              opportunity={item}
              recommendation={advice.service}
              reason={advice.reason}
              disabled={task.busy || !canSave}
            />
          )}
        </div>
      </div>
      {task.feedback}
    </article>
  );
}

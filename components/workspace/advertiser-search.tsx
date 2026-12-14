"use client";
import {useLeadResearch} from "./lead-research";

import { LeadLink as Link } from "./lead-navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  BookmarkPlus,
  BriefcaseBusiness,
  LoaderCircle,
  Search,
} from "lucide-react";
import {
  adPlatformLabels,
  type AdPlacement,
  type AdSearchCard,
  type AdSearchResponse,
} from "@/lib/agency/ad-search-types";
import { api, safeHttp } from "./client";
import { countryCode, LanguageField, LanguagePreview, niches } from "./market-fields";
import type { SearchLanguage } from "@/lib/discovery/language";
import { AdLocationField } from "./ad-location-field";
import { useWorkspace } from "./shell";
import { Empty, Field, Loading, Panel, useResource, useTask } from "./ui";

const searchUrl = "/api/workspace/ad-opportunities/search";

function ObservationTime({ value }: { value: string }) {
  const stamp = new Date(value);
  if (Number.isNaN(stamp.getTime())) return <>Date unavailable</>;
  return (
    <time dateTime={value}>
      {stamp.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    </time>
  );
}

function EvidenceLink({
  href,
  label,
  sponsored = false,
}: {
  href: string | null;
  label: string;
  sponsored?: boolean;
}) {
  const url = safeHttp(href ?? undefined);
  return url ? (
    <a
      href={url}
      target="_blank"
      rel={sponsored ? "sponsored noopener noreferrer" : "noopener noreferrer"}
    >
      {label} <ArrowUpRight size={14} aria-hidden="true" />
    </a>
  ) : null;
}

const adLinkLabels = {
  creative: "View original ad",
  sponsored: "View sponsored link",
  destination: "Open ad destination",
};
const sourceNotices = {
  unavailable: "Unavailable for this search",
  partial: "Some lookups were unavailable",
  skipped: "Skipped for this search",
};

function PlacementEvidence({ item }: { item: AdPlacement }) {
  const archive = item.platform === "transparency";
  const description = item.copy.startsWith(item.headline + " ")
    ? item.copy.slice(item.headline.length + 1)
    : item.copy;
  return (
    <li className="ad-placement">
      <div className="ad-placement-heading">
        <h4>{adPlatformLabels[item.platform]}</h4>
        <small>
          {archive ? "Country-level archive · " : ""}
          {archive && item.lastShown ? (
            <>
              Last shown <ObservationTime value={item.lastShown} />
            </>
          ) : (
            <>
              {archive ? "Retrieved" : "Observed"}{" "}
              <ObservationTime value={item.observedAt} />
            </>
          )}
        </small>
      </div>
      {(item.headline || description) && (
        <div className="ad-result-copy">
          {item.headline && <strong>{item.headline}</strong>}
          {description && description !== item.headline && <p>{description}</p>}
        </div>
      )}
      <div className="dc-links">
        {item.adUrlKind && item.adUrl ? (
          <EvidenceLink
            href={item.adUrl}
            label={adLinkLabels[item.adUrlKind]}
            sponsored={item.adUrlKind === "sponsored"}
          />
        ) : (
          <span className="wk-note">Direct ad link unavailable</span>
        )}
        {item.sourceUrl !== item.adUrl && (
          <EvidenceLink
            href={item.sourceUrl}
            label={archive ? "View archive source" : "View search source"}
          />
        )}
        {item.landingUrl !== item.adUrl && item.landingUrl !== item.sourceUrl && (
          <EvidenceLink href={item.landingUrl} label="Open landing page" />
        )}
      </div>
    </li>
  );
}

export function AdSourceNotices({
  sources,
}: {
  sources: AdSearchResponse["sources"];
}) {
  return (
    sources.some(({ status }) => status !== "ok") && (
      <ul className="ad-search-notices" aria-label="Source availability">
        {sources.map(
          ({ platform, status }) =>
            status !== "ok" && (
              <li key={platform}>
                <strong>{adPlatformLabels[platform]}</strong> ·{" "}
                {status === "skipped" && platform !== "transparency"
                  ? "Location targeting unavailable for this area"
                  : sourceNotices[status]}
              </li>
            ),
        )}
      </ul>
    )
  );
}

export function AdvertiserCard({
  item,
  savedId,
  onSaved,
}: {
  item: AdSearchCard;
  savedId?: string;
  onSaved?: (id: string) => void;
}) {
  const { reload } = useWorkspace();
  const research=useLeadResearch();
  const [prospectId, setProspectId] = useState(savedId ?? "");
  const save = useTask();
  return (
    <article className="dc-card" aria-label={item.business}>
      <div className="dc-card-header">
        <div>
          <h3>{item.business}</h3>
          <p className="ad-result-meta">{item.domain}</p>
        </div>
      </div>
      <ul className="ad-placements" aria-label="Advertising evidence">
        {item.placements.map((placement) => (
          <PlacementEvidence
            key={JSON.stringify([
              placement.platform,
              placement.adUrl,
              placement.sourceUrl,
              placement.headline,
            ])}
            item={placement}
          />
        ))}
      </ul>
      <div className="ad-result-report">
        <h4>
          {item.landing?.status === "checked"
            ? "Landing page check"
            : "Landing page check unavailable"}
        </h4>
        <p>
          {item.landing?.summary ??
            "The ad source did not supply a directly accessible landing page."}
        </p>
        {item.landing?.status === "checked" && (
          <>
            <small className="wk-note">
              {adPlatformLabels[item.platform]} destination checked{" "}
              <ObservationTime value={item.landing.checkedAt} />
            </small>
            {item.landing.signals.length > 0 && (
              <details>
                <summary>See page evidence</summary>
                <dl className="ad-signal-list">
                  {item.landing.signals.map((signal) => (
                    <div key={signal.label} className="ad-signal-pair">
                      <dt>{signal.label}</dt>
                      <dd>{signal.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </>
        )}
      </div>
      <div className="dc-card-foot">
        {prospectId ? (
          <Link
            className="wk-text-link"
            href={"/dashboard/prospects/" + encodeURIComponent(prospectId)}
          >
            Open saved prospect
          </Link>
        ) : item.saveToken ? (
          <button
            className="wk-secondary"
            type="button"
            disabled={save.busy}
            onClick={() =>
              void save.run(async () => {
                const saved = await api<{ prospectId: string }>(
                  "/api/workspace/ad-opportunities/save",
                  { token: item.saveToken },
                );
                const notice=await research.check(saved.prospectId);
                setProspectId(saved.prospectId);
                onSaved?.(saved.prospectId);
                reload();
                return notice;
              })
            }
          >
            <BookmarkPlus size={15} aria-hidden="true" />{" "}
            {save.busy ? "Saving…" : "Save prospect"}
          </button>
        ) : (
          <small className="wk-note">
            This result is available for review only.
          </small>
        )}
        {save.feedback}
      </div>
    </article>
  );
}

export function AdvertiserSearch({ onManual }: { onManual: () => void }) {
  const { data } = useWorkspace();
  const access = useResource<{
    enabled: boolean;
    eligible: boolean;
    maximum: number;
  }>(searchUrl);
  const preferences = data.preferences;
  const [niche, setNiche] = useState(preferences?.industries?.[0] ?? "");
  const [language, setLanguage] = useState<SearchLanguage>();
  const [location, setLocation] = useState(preferences?.cities?.[0] ?? "");
  const [locationKind, setLocationKind] = useState<"city" | "state">();
  const [country, setCountry] = useState(() =>
    countryCode(preferences?.countries?.[0]),
  );
  const [result, setResult] = useState<AdSearchResponse | null>(null);
  const task = useTask();
  return (
    <div className="ad-panels">
      <section className="wk-panel dc-search">
        <div className="dc-search-heading">
          <span className="dc-compass">
            <Search size={23} aria-hidden="true" />
          </span>
          <div>
            <h2>Search for advertisers</h2>
            <p>
              Search Google, Bing and Yahoo by niche and city or state. We also look up
              businesses from those results in Google Ads Transparency Center
              for your selected country.
            </p>
          </div>
        </div>
        {!access.data ? (
          <Loading error={access.error} retry={access.reload} />
        ) : !access.data.enabled ? (
          <div className="wk-form">
            <p role="status">
              Advertiser search needs a connected ad data provider.
            </p>
            <div className="ad-search-actions">
              <Link className="wk-text-link" href="/dashboard/integrations">
                View integration status
              </Link>
              <button className="wk-secondary" type="button" onClick={onManual}>
                Review an ad manually
              </button>
            </div>
          </div>
        ) : access.data.eligible === false ? (
          <div className="wk-form">
            <p>
              Advertiser search is available on plans with licensed discovery.
            </p>
            <div className="ad-search-actions">
              <Link className="wk-secondary" href="/dashboard/billing">
                View plans
              </Link>
              <button className="wk-text-link" type="button" onClick={onManual}>
                Review an ad manually
              </button>
            </div>
          </div>
        ) : (
          <form
            className="wk-form"
            onSubmit={(event) => {
              event.preventDefault();
              void task.run(async () => {
                setResult(null);
                setResult(
                  await api<AdSearchResponse>(searchUrl, {
                    niche: niche.trim(),
                    language,
                    city: location.trim(),
                    locationKind: locationKind ?? "auto",
                    country: country.trim().toUpperCase(),
                  }),
                );
              });
            }}
          >
            <fieldset
              disabled={task.busy}
              className="dc-fields ad-market-fields"
            >
              <Field label="Business niche">
                <div className="dc-input">
                  <BriefcaseBusiness aria-hidden="true" size={16} />
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    list="ad-search-niches"
                    value={niche}
                    onChange={(event) => setNiche(event.target.value)}
                    placeholder="e.g. Roofing"
                  />
                </div>
              </Field>
              <datalist id="ad-search-niches">
                {[
                  ...new Set([...(preferences?.industries ?? []), ...niches]),
                ].map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <AdLocationField
                value={location}
                country={country}
                onChange={(value, kind) => {
                  setLocation(value);
                  setLocationKind(kind);
                }}
              />
              <Field label="Country code">
                <input
                  value={country}
                  required
                  pattern="[A-Za-z]{2}"
                  maxLength={2}
                  placeholder="US"
                  title="Two-letter country code"
                  onChange={(event) => {
                    setCountry(event.target.value.toUpperCase());
                    setLocationKind(undefined);
                  }}
                />
              </Field>
              <LanguageField country={country} language={language} onChange={setLanguage} />
            </fieldset>
            <LanguagePreview country={country} industry={niche} language={language} />
            <div className="ad-search-actions">
              <button type="submit" disabled={task.busy} className="wk-primary">
                {task.busy ? (
                  <>
                    <LoaderCircle
                      size={16}
                      className="wk-spin"
                      aria-hidden="true"
                    />{" "}
                    Searching…
                  </>
                ) : (
                  <>
                    <Search size={16} aria-hidden="true" /> Search advertisers
                  </>
                )}
              </button>
              {task.busy && (
                <small role="status">
                  Finding ads and checking their landing pages…
                </small>
              )}
              {!task.busy && access.data.maximum > 0 && (
                <small className="wk-note">
                  Shares the monthly Discover allowance of {access.data.maximum}{" "}
                  searches.
                </small>
              )}
            </div>
            {task.feedback}
          </form>
        )}
      </section>
      {result && (
        <Panel title={(result.locationKind === "state" ? "Statewide advertiser results for " : "Advertiser results for ") + result.location}>
          <p className="wk-note" role="status">
            {result.results.length} {result.results.length === 1 ? "business" : "businesses"} with ad evidence. Searched{" "}
            <ObservationTime value={result.searchedAt} />.
          </p>
          <AdSourceNotices sources={result.sources} />
          {result.results.length > 0 ? (
            <div className="ad-result-list">
              {result.results.map((item) => (
                <AdvertiserCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <Empty title="No matching ads found">
              The available sources returned no matches. Try another niche, city or state.
            </Empty>
          )}
        </Panel>
      )}
    </div>
  );
}

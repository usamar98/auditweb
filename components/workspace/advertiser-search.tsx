"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  BookmarkPlus,
  BriefcaseBusiness,
  LoaderCircle,
  Search,
} from "lucide-react";
import type {
  AdSearchCard,
  AdSearchResponse,
} from "@/lib/agency/ad-search-types";
import { api, safeHttp } from "./client";
import { CityField, countryCode, niches } from "./market-fields";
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

function AdvertiserCard({ item }: { item: AdSearchCard }) {
  const { reload } = useWorkspace();
  const [prospectId, setProspectId] = useState("");
  const save = useTask();
  const adLabel =
    item.adUrlKind === "creative"
      ? "View original ad"
      : item.adUrlKind === "sponsored"
        ? "View sponsored link"
        : "Open ad destination";
  const duplicateDestination =
    item.adUrlKind === "destination" && item.adUrl === item.landingUrl;
  const description = item.copy.startsWith(item.headline + " ")
    ? item.copy.slice(item.headline.length + 1)
    : item.copy;

  return (
    <article className="dc-card" aria-label={item.business}>
      <div className="dc-card-header">
        <div>
          <h3>{item.business}</h3>
          <p className="ad-result-meta">{item.domain}</p>
        </div>
        <small className="ad-result-meta">
          Ad observed <ObservationTime value={item.observedAt} />
        </small>
      </div>
      <blockquote className="ad-result-copy">
        {item.headline && <strong>{item.headline}</strong>}
        {description && description !== item.headline && <p>{description}</p>}
      </blockquote>
      <div className="dc-links">
        <EvidenceLink
          href={item.adUrl}
          label={adLabel}
          sponsored={item.adUrlKind === "sponsored"}
        />
        <EvidenceLink href={item.sourceUrl} label="View search source" />
        {!duplicateDestination && (
          <EvidenceLink href={item.landingUrl} label="Open landing page" />
        )}
      </div>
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
              Checked <ObservationTime value={item.landing.checkedAt} />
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
                setProspectId(saved.prospectId);
                reload();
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
  const [city, setCity] = useState(preferences?.cities?.[0] ?? "");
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
              Find sponsored Google results shown in your chosen city. Each
              match includes the ad evidence and an automatic check of its
              landing page when available.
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
                    city: city.trim(),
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
              <CityField
                city={city}
                country={country}
                preferences={preferences?.cities ?? []}
                onChange={setCity}
              />
              <Field label="Country code">
                <input
                  value={country}
                  required
                  pattern="[A-Za-z]{2}"
                  maxLength={2}
                  placeholder="US"
                  title="Two-letter country code"
                  onChange={(event) =>
                    setCountry(event.target.value.toUpperCase())
                  }
                />
              </Field>
            </fieldset>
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
        <Panel title={"Advertisers shown in " + result.location}>
          {result.results.length > 0 ? (
            <div className="ad-result-list">
              <p className="wk-note" role="status">
                {result.results.length}{" "}
                {result.results.length === 1 ? "Google Search placement" : "Google Search placements"} reported by DataForSEO. Businesses can
                advertise here from elsewhere. Searched{" "}
                <ObservationTime value={result.searchedAt} />.
              </p>
              {result.results.map((item) => (
                <AdvertiserCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <Empty title="No sponsored results observed">
              Try a nearby city or a different niche. Ad placements change
              between searches.
            </Empty>
          )}
        </Panel>
      )}
    </div>
  );
}

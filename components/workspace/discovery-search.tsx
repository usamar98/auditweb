"use client";

import { useRef, useState } from "react";
import {
  BriefcaseBusiness,
  CheckCircle2,
  ChevronDown,
  House,
  LoaderCircle,
  Search,
  SlidersHorizontal,
  Stethoscope,
  Trees,
  Utensils,
  Wrench,
} from "lucide-react";
import {
  DISCOVERY_RADII_KM,
  DISCOVERY_RESULT_LIMIT,
} from "@/lib/discovery/limits";
import type { DiscoveryWin } from "@/lib/discovery/market-types";
import type { SourceSelection } from "@/lib/discovery/combined";
import { discoveryPresets } from "@/lib/discovery/research-filters";
import type { DiscoveryQuery } from "@/lib/discovery/types";
import {
  CityField,
  CountryField,
  NicheField,
  countryCode,
  nicheChoices,
} from "./market-fields";
import { useWorkspace } from "./shell";
import { Field } from "./ui";

export type SearchDraft = DiscoveryQuery & {
  seed: string;
  preset: string;
  region: string;
};

const shortcuts = new Map([
  ["Roofing", House],
  ["Plumbing", Wrench],
  ["Dentists", Stethoscope],
  ["Restaurants", Utensils],
  ["Landscaping", Trees],
]);

export function DiscoverySearch({
  draft,
  mapsLimit,
  sources,
  adsConfigured,
  setSources,
  update,
  wins,
  busy,
  onSearch,
}: {
  draft: SearchDraft;
  mapsLimit: number;
  sources: SourceSelection;
  adsConfigured: boolean;
  setSources: (sources: SourceSelection) => void;
  update: (changes: Partial<SearchDraft>) => void;
  wins: DiscoveryWin[];
  busy: boolean;
  onSearch: () => void;
}) {
  const { data } = useWorkspace();
  const { industries = [], cities = [], countries = [] } = data.preferences;
  const { industry, country, city, radiusKm, seed, preset, region } = draft;
  const [expanded, setExpanded] = useState(false);
  const cityInput = useRef<HTMLInputElement>(null);
  const picks = nicheChoices([...industries, ...shortcuts.keys()]).slice(0, 5);
  const client = wins.find((win) => win.id === seed);
  const activeOptions = [preset, client?.name, region.trim()].filter(Boolean);
  const chooseIndustry = (value: string) =>
    update({ industry: value, preset: "", seed: "" });

  return (
    <form
      className="dc-finder"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch();
      }}
    >
      <fieldset disabled={busy}>
        <div className="dc-finder-head">
          <h2>Find leads</h2>
          <button
            type="button"
            className="dc-disclosure"
            aria-controls="dc-options"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            More options
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </div>
        <div id="dc-options" hidden={!expanded}>
          <div className="dc-options">
            <Field label="Service preset">
              <select
                value={preset}
                onChange={(event) => {
                  const choice = discoveryPresets.find(
                    (p) => p.name === event.target.value,
                  );
                  update(
                    choice
                      ? {
                          preset: choice.name,
                          industry: choice.industry,
                          seed: "",
                        }
                      : { preset: "" },
                  );
                }}
              >
                <option value="">All services</option>
                {discoveryPresets.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
            </Field>
            <Field
              label="State or region code"
              hint="Optional if you choose a city from the list."
            >
              <input
                value={region}
                maxLength={12}
                disabled={city.includes(",")}
                placeholder={
                  city.includes(",") ? "Included in city" : "e.g. TX"
                }
                onChange={(e) => update({ region: e.target.value })}
              />
            </Field>
            {wins.length > 0 && (
              <Field label="Find more like a won client">
                <select
                  value={seed}
                  onChange={(e) => {
                    const win = wins.find((w) => w.id === e.target.value);
                    update(
                      win
                        ? {
                            seed: win.id,
                            industry: win.industry || industry,
                            country: win.country || country,
                            city: win.city || city,
                            radiusKm:
                              win.radiusKm === undefined
                                ? radiusKm
                                : win.radiusKm,
                            region: "",
                            preset: "",
                          }
                        : { seed: "" },
                    );
                  }}
                >
                  <option value="">Choose a client</option>
                  {wins.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
        </div>
        {!expanded && activeOptions.length > 0 && (
          <div className="dc-active-options wk-inline">
            <span>{activeOptions.join(" · ")}</span>
            <button
              type="button"
              className="wk-text-link"
              onClick={() => update({ preset: "", region: "", seed: "" })}
            >
              Clear options
            </button>
          </div>
        )}
        <div
          className="dc-picks"
          role="group"
          aria-label="Quick business types"
        >
          {picks.map((name) => {
            const Icon = shortcuts.get(name) ?? BriefcaseBusiness;
            return (
              <button
                type="button"
                key={name}
                aria-pressed={industry.toLowerCase() === name.toLowerCase()}
                onClick={() => {
                  chooseIndustry(name);
                  if (country && !city.trim()) cityInput.current?.focus();
                }}
              >
                <Icon size={15} aria-hidden="true" />
                {name}
              </button>
            );
          })}
        </div>
        <div
          className="dc-search-sources"
          role="group"
          aria-label="Search sources"
        >
          <span>
            <CheckCircle2 size={16} aria-hidden="true" />
            Local businesses
          </span>
          <label>
            <input
              type="checkbox"
              checked={sources.buyers}
              disabled={data.workspace.plan === "free"}
              onChange={(e) =>
                setSources({ ...sources, buyers: e.target.checked })
              }
            />
            Active Buyer Radar
            {data.workspace.plan === "free" && <small>Paid plan</small>}
          </label>
          <label>
            <input
              type="checkbox"
              checked={sources.ads}
              disabled={!adsConfigured || data.workspace.plan === "free"}
              onChange={(e) =>
                setSources({ ...sources, ads: e.target.checked })
              }
            />
            Ad opportunities
            {data.workspace.plan === "free" ? (
              <small>Paid plan</small>
            ) : !adsConfigured ? (
              <small>Setup required</small>
            ) : null}
          </label>
          <small className="dc-usage" role="status">
            {sources.ads
              ? "Uses up to 2 monthly searches"
              : "Uses 1 monthly search"}
          </small>
        </div>
        <div className="dc-search-grid">
          <NicheField
            value={industry}
            preferences={industries}
            onChange={chooseIndustry}
          />
          <CountryField
            value={country}
            onChange={(value) =>
              update({ country: value, city: "", region: "" })
            }
          />
          <CityField
            inputRef={cityInput}
            city={city}
            country={country}
            preferences={country === countryCode(countries[0]) ? cities : []}
            onChange={(value) =>
              update({ city: value, region: value.includes(",") ? "" : region })
            }
          />
          <Field label="Search radius">
            <select
              value={radiusKm ?? "none"}
              onChange={(event) => {
                if (event.target.value === "none") {
                  update({ radiusKm: null });
                  return;
                }
                const km = DISCOVERY_RADII_KM.find(
                  (value) => value === Number(event.target.value),
                );
                if (km) update({ radiusKm: km });
              }}
            >
              <option value="none">No radius</option>
              {DISCOVERY_RADII_KM.map((km) => (
                <option key={km} value={km}>
                  {km} km
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className="wk-primary" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle size={16} className="wk-spin" /> Searching…
              </>
            ) : (
              <>
                <Search size={16} /> Find businesses
              </>
            )}
          </button>
        </div>
        <p className="wk-note">
          {radiusKm === null
            ? "Search across the selected city without a distance limit. "
            : (sources.buyers || sources.ads) &&
              "Radius applies only to local listings. "}
          {sources.ads && "A fresh ad search uses one extra search. "}
          Up to {DISCOVERY_RESULT_LIMIT} local businesses. No audit credits
          used.
          {data.workspace.plan === "free" &&
            " Free includes 3 searches per month."}
          {mapsLimit > 0 &&
            ` Google Maps checks websites and public contacts for up to ${mapsLimit} ${mapsLimit === 1 ? "lead" : "leads"}.`}
        </p>
      </fieldset>
    </form>
  );
}

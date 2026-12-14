"use client";

import { useRef, useState } from "react";
import {
  BriefcaseBusiness,
  LockKeyhole,
  CircleDashed,
  Gauge,
  MapPinned,
  Megaphone,
  Radar,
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
  LanguageField,
  LanguagePreview,
  NicheField,
  countryCode,
  nicheChoices,
} from "./market-fields";
import { useWorkspace } from "./shell";
import { Atlas } from "./atlas";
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
  const free = data.workspace.plan === "free";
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
        <Atlas className="dc-finder-head">
          <div>
            <h2>Find leads</h2>
            <p>
              Up to {DISCOVERY_RESULT_LIMIT} listings · No audit credits used
            </p>
          </div>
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
        </Atlas>
        <div className="dc-finder-body">
          <div id="dc-options" hidden={!expanded}>
            <div className="dc-options">
              <LanguageField
                country={country}
                language={draft.language}
                onChange={(language) => update({ language })}
              />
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
          <div className="dc-search-grid">
            <NicheField
              value={industry}
              country={country}
              language={draft.language}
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
                update({
                  city: value,
                  region: value.includes(",") ? "" : region,
                })
              }
            />
            <Field label="Search radius">
              <span className="dc-input dc-radius">
                <CircleDashed size={16} aria-hidden="true" />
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
              </span>
            </Field>
          </div>
          <div
            className="dc-picks"
            role="group"
            aria-label="Quick business types"
          >
            <span>Quick picks</span>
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

          <LanguagePreview
            country={country}
            industry={industry}
            language={draft.language}
          />
          <div className="dc-source-title">Search sources</div>
          <div
            className="dc-search-sources"
            role="group"
            aria-label="Search sources"
          >
            <div className="dc-source-option">
              <span className="dc-source-icon">
                <MapPinned size={19} aria-hidden="true" />
              </span>
              <span>
                Local businesses<small>Always included</small>
              </span>
              <span className="dc-included" title="Always included">
                <LockKeyhole size={15} aria-hidden="true" />
              </span>
            </div>
            <label className="dc-source-option">
              <span className="dc-source-icon">
                <Radar size={20} aria-hidden="true" />
              </span>
              <span>
                Active Buyer Radar
                <small>{free ? "Paid plan" : "Public project requests"}</small>
              </span>
              <input
                type="checkbox"
                checked={sources.buyers}
                disabled={free}
                onChange={(e) =>
                  setSources({ ...sources, buyers: e.target.checked })
                }
              />
            </label>
            <label className="dc-source-option">
              <span className="dc-source-icon">
                <Megaphone size={19} aria-hidden="true" />
              </span>
              <span>
                Ad opportunities
                <small>
                  {free
                    ? "Paid plan"
                    : !adsConfigured
                      ? "Setup required"
                      : "Businesses running ads"}
                </small>
              </span>
              <input
                type="checkbox"
                checked={sources.ads}
                disabled={!adsConfigured || free}
                onChange={(e) =>
                  setSources({ ...sources, ads: e.target.checked })
                }
              />
            </label>
          </div>
        </div>
        <div className="dc-submit">
          <span className="dc-usage" role="status">
            <Gauge size={17} aria-hidden="true" />
            {sources.ads
              ? "Uses up to 2 monthly searches"
              : "Uses 1 monthly search"}
          </span>
          <p className="wk-note">
            {country === "BR" &&
              radiusKm !== null &&
              "Choose No radius to include Brazil’s CNPJ register. "}
            {radiusKm === null
              ? "Search across the selected city without a distance limit. "
              : (sources.buyers || sources.ads) &&
                "Radius applies only to local listings. "}
            {sources.ads && "A fresh ad search uses one extra search. "}
            {free && "Free includes 3 searches per month. "}
            {mapsLimit > 0 &&
              `Google Maps checks websites and public contacts for up to ${mapsLimit} ${mapsLimit === 1 ? "lead" : "leads"}.`}
          </p>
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
      </fieldset>
    </form>
  );
}

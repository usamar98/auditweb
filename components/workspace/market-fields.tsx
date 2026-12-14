"use client";
import { useEffect, useState, type Ref } from "react";
import { BriefcaseBusiness, Globe2, Languages, MapPin } from "lucide-react";
import { discoveryCountries } from "@/lib/discovery/countries";
import { MarketCombobox } from "./market-combobox";
import { api } from "./client";
import { Field } from "./ui";

import {
  languageCodes,
  languageLabels,
  marketLanguage,
  nicheNames,
  searchPhrase,
  type SearchLanguage,
} from "@/lib/discovery/language";

export const niches = nicheNames;

export function LanguageField({
  country,
  language,
  onChange,
}: {
  country: string;
  language?: SearchLanguage;
  onChange: (value?: SearchLanguage) => void;
}) {
  return (
    <Field label="Search language" icon={Languages}>
      <select
        value={language ?? ""}
        onChange={(e) =>
          onChange(languageCodes.find((code) => code === e.target.value))
        }
      >
        <option value="">
          Automatic · {languageLabels[marketLanguage(country)]}
        </option>
        {languageCodes.map((code) => (
          <option value={code} key={code} lang={code}>
            {languageLabels[code]}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function LanguagePreview({
  country,
  language,
  industry,
}: {
  country: string;
  language?: SearchLanguage;
  industry: string;
}) {
  const code = marketLanguage(country, language);
  const term = searchPhrase(industry, country, language);
  if (!language && code === "en" && term === industry.trim()) return null;
  return (
    <p className="wk-note" aria-live="polite">
      Search language · <strong lang={code}>{languageLabels[code]}</strong>
      {term && (
        <>
          {" "}
          · <bdi lang={code}>{term}</bdi>
        </>
      )}
    </p>
  );
}

const names = new Intl.DisplayNames(["en"], { type: "region" });
const nativeNames = new Map(
  languageCodes.map(
    (code) =>
      [code, new Intl.DisplayNames([code], { type: "region" })] as const,
  ),
);
const countries = discoveryCountries
  .map((code) => ({ code, name: names.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

export function countryCode(value?: string) {
  if (!value) return "US";
  const text = value.trim().toUpperCase();
  if (text === "UK") return "GB";
  if (/^[A-Z]{2}$/.test(text)) return text;
  if (text === "USA") return "US";
  if (text === "UAE") return "AE";
  return (
    countries.find(
      ({ name, code }) =>
        name.toUpperCase() === text ||
        nativeNames.get(marketLanguage(code))?.of(code)?.toUpperCase() === text,
    )?.code ?? ""
  );
}

export function CountryField({
  value,
  onChange,
}: {
  value: string;
  onChange: (country: string) => void;
}) {
  return (
    <Field label="Country" icon={Globe2}>
      <select
        required
        value={discoveryCountries.includes(value) ? value : ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="" disabled>
          Choose country
        </option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function nicheChoices(items: string[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function NicheField({
  value,
  country = "US",
  language,
  preferences,
  onChange,
}: {
  value: string;
  country?: string;
  language?: SearchLanguage;
  preferences: string[];
  onChange: (industry: string) => void;
}) {
  const choices = nicheChoices([...preferences, ...niches]);
  const query = value.trim().toLowerCase();
  const local = (item: string) => searchPhrase(item, country, language);
  const options = choices.some((item) => item.toLowerCase() === query)
    ? choices
    : choices.filter((item) =>
        [item, local(item)].some((term) => term.toLowerCase().includes(query)),
      );
  return (
    <MarketCombobox
      label="Business niche"
      listLabel="Business types"
      icon={BriefcaseBusiness}
      maxLength={80}
      placeholder="e.g. Roofing"
      value={value}
      options={options.map((name) => ({
        value: name,
        hint:
          local(name).toLowerCase() !== name.toLowerCase()
            ? local(name)
            : undefined,
      }))}
      onChange={onChange}
    />
  );
}

export function CityField({
  city,
  inputRef,
  country,
  preferences,
  onChange,
}: {
  city: string;
  inputRef: Ref<HTMLInputElement>;
  country: string;
  preferences: string[];
  onChange: (city: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [options, setOptions] = useState<{
    key: string;
    cities: string[];
  } | null>(null);
  const query = new URLSearchParams({ q: city.trim(), country }).toString();
  useEffect(() => {
    if (!focused || city.trim().length === 1 || country.length !== 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        void api<{ cities: string[] }>(
          "/api/workspace/discovery-cities?" + query,
          undefined,
          controller.signal,
        )
          .then((data) => {
            if (!controller.signal.aborted)
              setOptions({ key: query, cities: data.cities });
          })
          .catch(() => {
            /* Typed cities remain valid if suggestions are unavailable. */
          });
      },
      city.trim() ? 200 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [city, country, focused, query]);
  const suggestions = new Set([
    ...(options?.key === query ? options.cities : []),
    ...preferences.filter((name) =>
      name.toLowerCase().startsWith(city.trim().toLowerCase()),
    ),
  ]);
  // One identical suggestion covers the submit button on small screens.
  if (suggestions.size === 1 && suggestions.has(city.trim()))
    suggestions.clear();
  return (
    <MarketCombobox
      label="City"
      inputRef={inputRef}
      listLabel="Matching cities"
      icon={MapPin}
      placeholder="Choose a city"
      value={city}
      options={[...suggestions].map((name) => ({ value: name }))}
      onOpenChange={setFocused}
      onChange={onChange}
    />
  );
}

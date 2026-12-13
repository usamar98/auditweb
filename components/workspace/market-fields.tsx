"use client";
import { useEffect, useState, type Ref } from "react";
import { BriefcaseBusiness, MapPin } from "lucide-react";
import { discoveryCountries } from "@/lib/discovery/countries";
import { MarketCombobox } from "./market-combobox";
import { api } from "./client";
import { Field } from "./ui";

export const niches = [
  "Roofing",
  "Plumbing",
  "HVAC",
  "Landscaping",
  "Cleaning",
  "Electricians",
  "Dentists",
  "Hair salons",
  "Restaurants",
  "Cafes",
  "Construction",
  "Auto repair",
  "Law firms",
  "Gyms",
  "Bakeries",
  "Clothing stores",
];

const names = new Intl.DisplayNames(["en"], { type: "region" });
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
  return countries.find(({ name }) => name.toUpperCase() === text)?.code ?? "";
}

export function CountryField({
  value,
  onChange,
}: {
  value: string;
  onChange: (country: string) => void;
}) {
  return (
    <Field label="Country">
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
  preferences,
  onChange,
}: {
  value: string;
  preferences: string[];
  onChange: (industry: string) => void;
}) {
  const choices = nicheChoices([...preferences, ...niches]);
  const query = value.trim().toLowerCase();
  const options = choices.some((item) => item.toLowerCase() === query)
    ? choices
    : choices.filter((item) => item.toLowerCase().includes(query));
  return (
    <MarketCombobox
      label="Business niche"
      listLabel="Business types"
      icon={BriefcaseBusiness}
      maxLength={80}
      placeholder="e.g. Roofing"
      value={value}
      options={options.map((name) => ({ value: name }))}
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

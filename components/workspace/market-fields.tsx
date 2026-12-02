"use client";
import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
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
];

export function countryCode(value?: string) {
  if (!value) return "US";
  const text = value.trim().toUpperCase();
  if (text === "UK") return "GB";
  if (/^[A-Z]{2}$/.test(text)) return text;
  const names = new Intl.DisplayNames(["en"], {
    type: "region",
    fallback: "none",
  });
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (names.of(code)?.toUpperCase() === text) return code;
    }
  }
  return "";
}

export function CityField({
  city,
  country,
  preferences,
  onChange,
}: {
  city: string;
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
    if (!focused || city.trim().length < 2 || country.length !== 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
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
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [city, country, focused, query]);
  const suggestions = new Set([
    ...preferences,
    ...(options?.key === query ? options.cities : []),
  ]);
  return (
    <>
      <Field label="City">
        <div className="dc-input">
          <MapPin size={16} aria-hidden="true" />
          <input
            required
            maxLength={120}
            list="discovery-cities"
            placeholder="e.g. Austin"
            value={city}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      </Field>
      <datalist id="discovery-cities">
        {[...suggestions].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}

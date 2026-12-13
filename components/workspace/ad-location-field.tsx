"use client";

import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { api } from "./client";
import { MarketCombobox } from "./market-combobox";

type LocationOption = { value: string; label: string; kind: "city" | "state" };

export function AdLocationField({
  value,
  country,
  onChange,
}: {
  value: string;
  country: string;
  onChange: (value: string, kind?: LocationOption["kind"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState<{
    query: string;
    items: LocationOption[];
  } | null>(null);
  const query = new URLSearchParams({ q: value.trim(), country }).toString();
  const canSuggest = value.trim().length >= 2 && /^[A-Z]{2}$/.test(country);
  useEffect(() => {
    if (!open || !canSuggest) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api<{ items: LocationOption[] }>(
        "/api/workspace/ad-opportunities/locations?" + query,
        undefined,
        controller.signal,
      )
        .then(({ items }) => {
          if (!controller.signal.aborted) setResponse({ query, items });
        })
        .catch(() => {
          // The form can still submit the typed location when suggestions are unavailable.
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, canSuggest, open]);
  const options = canSuggest && response?.query === query ? response.items : [];
  return (
    <MarketCombobox
      label="City or state"
      listLabel="Matching locations"
      icon={MapPin}
      placeholder="e.g. Austin, TX or Texas"
      value={value}
      options={options.map((item) => ({
        ...item,
        hint: item.kind === "city" ? "City" : "State / province",
      }))}
      onOpenChange={setOpen}
      onChange={(text, item) => onChange(text, item?.kind)}
    />
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { api } from "./client";
import { Field } from "./ui";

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
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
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
  const options =
    open && canSuggest && response?.query === query ? response.items : [];
  const expanded = options.length > 0;
  useEffect(() => {
    if (active >= 0)
      list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function close() {
    setOpen(false);
    setActive(-1);
  }
  function choose(option: LocationOption) {
    onChange(option.value, option.kind);
    close();
  }

  return (
    <div className="ad-location-field">
      <Field label="City or state">
        <div className="dc-input">
          <MapPin size={16} aria-hidden="true" />
          <input
            required
            maxLength={120}
            autoComplete="off"
            placeholder="e.g. Austin, TX or Texas"
            value={value}
            role="combobox"
            aria-autocomplete="list"
            aria-controls={expanded ? listId : undefined}
            aria-expanded={expanded}
            aria-activedescendant={
              expanded && active >= 0 ? listId + "-" + active : undefined
            }
            onFocus={() => setOpen(true)}
            onBlur={close}
            onChange={(event) => {
              onChange(event.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && open) {
                event.preventDefault();
                close();
              }
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setOpen(true);
                if (expanded)
                  setActive(
                    event.key === "ArrowDown"
                      ? Math.min(active + 1, options.length - 1)
                      : active < 0
                        ? options.length - 1
                        : Math.max(0, active - 1),
                  );
              }
              if (event.key === "Enter" && expanded && options[active]) {
                event.preventDefault();
                choose(options[active]);
              }
            }}
          />
        </div>
      </Field>
      {expanded && (
        <ul
          id={listId}
          ref={list}
          role="listbox"
          aria-label="Matching locations"
        >
          {options.map((option, i) => (
            <li
              key={option.kind + ":" + option.value}
              id={listId + "-" + i}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              <span>{option.label}</span>
              <small>
                {option.kind === "city" ? "City" : "State / province"}
              </small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

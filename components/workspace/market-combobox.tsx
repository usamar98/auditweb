"use client";

import { useEffect, useId, useRef, useState, type Ref } from "react";
import type { LucideIcon } from "lucide-react";
import { Field } from "./ui";

// Suggestions are optional. Keep free text usable even if a lookup fails.
export function MarketCombobox<
  T extends { value: string; label?: string; hint?: string },
>({
  label,
  listLabel,
  icon: Icon,
  inputRef,
  placeholder,
  maxLength = 120,
  value,
  options,
  onChange,
  onOpenChange,
}: {
  label: string;
  listLabel: string;
  icon: LucideIcon;
  inputRef?: Ref<HTMLInputElement>;
  placeholder: string;
  maxLength?: number;
  value: string;
  options: T[];
  onChange: (value: string, option?: T) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const expanded = open && options.length > 0;
  useEffect(() => {
    if (active >= 0)
      list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function toggle(show: boolean) {
    setOpen(show);
    onOpenChange?.(show);
    setActive(-1);
  }
  function choose(option: T) {
    onChange(option.value, option);
    toggle(false);
  }

  return (
    <div className="dc-combobox">
      <Field label={label}>
        <div className="dc-input">
          <Icon size={16} aria-hidden="true" />
          <input
            type="search"
            ref={inputRef}
            required
            maxLength={maxLength}
            autoComplete="off"
            placeholder={placeholder}
            value={value}
            role="combobox"
            aria-autocomplete="list"
            aria-controls={expanded ? listId : undefined}
            aria-expanded={expanded}
            aria-activedescendant={
              expanded && options[active] ? listId + "-" + active : undefined
            }
            onFocus={() => toggle(true)}
            onClick={() => toggle(true)}
            onBlur={() => toggle(false)}
            onChange={(event) => {
              onChange(event.target.value);
              toggle(true);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && open) {
                event.preventDefault();
                toggle(false);
              }
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (!open) toggle(true);
                if (options.length)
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
        <ul id={listId} ref={list} role="listbox" aria-label={listLabel}>
          {options.map((option, i) => (
            <li
              key={option.value + ":" + option.hint}
              id={listId + "-" + i}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              <span>{option.label ?? option.value}</span>
              {option.hint && <small>{option.hint}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

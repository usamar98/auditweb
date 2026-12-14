"use client";

import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, errorText } from "./client";
import { useWorkspace } from "./shell";

const Research = createContext<{
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  check: (id: string) => Promise<string>;
}>({ enabled: false, setEnabled: () => {}, check: async () => "" });

export function useLeadResearch() {
  return useContext(Research);
}

export function LeadResearch({ children }: { children: ReactNode }) {
  const { data } = useWorkspace();
  const key = "sitetopitch:auto-contacts:v1:" + data.workspace.id;
  const [enabled, choose] = useState(() => {
    try {
      return localStorage.getItem(key) !== "off";
    } catch {
      return true;
    }
  });
  function setEnabled(value: boolean) {
    choose(value);
    try {
      localStorage.setItem(key, value ? "on" : "off");
    } catch {
      /* Keep the current session choice if storage is disabled. */
    }
  }
  const checking = useRef(new Map<string, Promise<string>>());
  function check(id: string) {
    if (!enabled || !id) return Promise.resolve("");
    const existing = checking.current.get(id);
    if (existing) return existing;
    const pending = api<{ reused?: boolean; count: number }>(
      "/api/research/" + encodeURIComponent(id),
      {
        action: "enrich",
        reuseRecent: true,
      },
    )
      .then((result) => {
        return result.reused
          ? "Recent contact check reused."
          : result.count
            ? "Public contacts updated."
            : "No additional contacts found.";
      })
      .catch((error) => "Contact check skipped. " + errorText(error))
      .finally(() => checking.current.delete(id));
    checking.current.set(id, pending);
    return pending;
  }
  return (
    <Research.Provider value={{ enabled, setEnabled, check }}>
      {children}
    </Research.Provider>
  );
}

export function ContactPreference() {
  const research = useLeadResearch();
  return (
    <label className="wk-check ld-auto">
      <input
        type="checkbox"
        checked={research.enabled}
        onChange={(e) => research.setEnabled(e.target.checked)}
      />
      <span>
        Check contacts on save
        <small>
          Uses a daily check for missing contacts. Reuses checks for 7 days.
        </small>
      </span>
    </label>
  );
}

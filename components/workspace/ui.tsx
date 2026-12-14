"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Inbox,
  LoaderCircle,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { api, errorText } from "./client";

export function useResource<T>(url: string, refreshMs = 0, version?: unknown) {
  const [snapshot, setSnapshot] = useState<{ path: string; value: T } | null>(
    null,
  );
  const [failure, setFailure] = useState<{
    path: string;
    message: string;
  } | null>(null);
  const data = snapshot?.path === url ? snapshot.value : null;
  const error = failure?.path === url ? failure.message : "";
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    const get = async () => {
      try {
        const value = await api<T>(url, undefined, abort.signal);
        if (!abort.signal.aborted) {
          setSnapshot({ path: url, value });
          setFailure(null);
        }
      } catch (e) {
        if (!abort.signal.aborted)
          setFailure({ path: url, message: errorText(e) });
      }
    };
    void get();
    const timer = refreshMs
      ? window.setInterval(() => {
          if (!document.hidden) void get();
        }, refreshMs)
      : undefined;
    return () => {
      abort.abort();
      window.clearInterval(timer);
    };
  }, [url, refreshMs, revision, version]);
  return { data, error, reload };
}

export function useTask() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function run(callback: () => Promise<string | void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNotice((await callback()) || "");
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const feedback = (
    <>
      {error && (
        <p className="wk-alert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="wk-alert" role="status">
          {notice}
        </p>
      )}
    </>
  );
  return { run, busy, feedback };
}
export function Loading({
  error,
  retry,
}: {
  error?: string;
  retry?: () => void;
}) {
  if (error)
    return (
      <div className="wk-empty">
        <TriangleAlert />
        <h3>Unable to load this view</h3>
        <p role="alert">{error}</p>
        {retry && (
          <button className="wk-secondary" onClick={retry}>
            Try again
          </button>
        )}
      </div>
    );
  return (
    <div className="wk-loading" role="status">
      <LoaderCircle size={18} /> Loading workspace data…
    </div>
  );
}
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="wk-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}
export function Panel({
  title,
  children,
  accessory,
}: {
  title?: string;
  children: ReactNode;
  accessory?: ReactNode;
}) {
  return (
    <section className="wk-panel">
      {title && (
        <header>
          <h2>{title}</h2>
          {accessory}
        </header>
      )}
      {children}
    </section>
  );
}
export function Empty({
  title,
  children,
  href,
  cta,
}: {
  title: string;
  children: ReactNode;
  href?: string;
  cta?: string;
}) {
  return (
    <div className="wk-empty">
      <span className="wk-empty-icon">
        <Inbox size={22} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {href && (
        <Link className="wk-text-link" href={href}>
          {cta}
          <ArrowRight size={14} />
        </Link>
      )}
    </div>
  );
}
export function Field({
  label,
  children,
  hint,
  icon: Icon,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  icon?: LucideIcon;
}) {
  return (
    <label className="wk-field">
      <span>{label}</span>
      {Icon ? (
        <span className="wk-field-control">
          <Icon size={17} aria-hidden="true" />
          {children}
        </span>
      ) : (
        children
      )}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Submit({
  busy,
  children,
}: {
  busy: boolean;
  children: ReactNode;
}) {
  return (
    <button className="wk-primary" type="submit" disabled={busy}>
      {busy ? (
        <>
          <LoaderCircle size={15} className="wk-spin" /> Working…
        </>
      ) : (
        children
      )}
    </button>
  );
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="wk-badge">{children}</span>;
}
export function StringList({ values }: { values?: string[] }) {
  return (
    <div className="wk-tags">
      {values?.map((v) => (
        <Badge key={v}>{v}</Badge>
      ))}
    </div>
  );
}
export function Metric({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="wk-metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
export function Table({
  head,
  children,
}: {
  head: string[];
  children: ReactNode;
}) {
  return (
    <div className="wk-table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

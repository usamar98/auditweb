"use client";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { ScanSearch, LoaderCircle, Calculator, MapPin } from "lucide-react";
import { calculateRoi, initialScenario, type Scenario } from "@/lib/roi";
import type { AuditResult } from "@/lib/intelligence/types";
import { SampleReport } from "./opportunity-demo";
import { examples } from "@/lib/marketing";

const inputFields: [keyof Scenario, string, number][] = [
  ["spend", "Monthly advertising spend ($)", 1],
  ["cpc", "Average cost per click ($)", 0.01],
  ["current", "Current conversion rate (%)", 0.1],
  ["proposed", "Proposed conversion rate (%)", 0.1],
  ["close", "Lead-to-customer close rate (%)", 0.1],
  ["value", "Average customer value ($)", 1],
];
export function RoiCalculator() {
  const [values, setValues] = useState(initialScenario);
  const result = calculateRoi(values);
  const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return (
    <div className="calculator">
      <div className="tool-card">
        <div className="tool-card-heading">
          <Calculator size={20} />
          <h2>Your assumptions</h2>
        </div>
        <div className="field-grid">
          {inputFields.map(([key, label, step]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                step={step}
                min={key === "cpc" ? 0.01 : 0}
                max={
                  ["current", "proposed", "close"].includes(key)
                    ? 100
                    : undefined
                }
                value={Number.isNaN(values[key]) ? "" : values[key]}
                onChange={(e) =>
                  setValues({ ...values, [key]: e.target.valueAsNumber })
                }
              />
            </label>
          ))}
        </div>
      </div>
      <div className="scenario-result" aria-live="polite">
        <span className="section-label">Monthly scenario</span>
        {result ? (
          <>
            <strong>
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
                maximumFractionDigits: 0,
              }).format(result.revenue)}
            </strong>
            <p>Potential additional gross revenue</p>
            <dl>
              {Object.entries({
                ["Estimated clicks"]: result.clicks,
                ["Current leads"]: result.leads,
                ["Improved leads"]: result.improved,
                ["Additional leads"]: result.extra,
                ["Additional customers"]: result.customers,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{decimal.format(v)}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p>
            Enter a positive cost per click and valid percentages from 0 to 100.
          </p>
        )}
      </div>
    </div>
  );
}

type Job = {
  status: string;
  result?: Pick<AuditResult, "findings" | "score" | "limitations"> & {
    recommendations: { summary: string };
    facts?: string[][];
  };
  error?: string;
};
const urlSchema = z
  .string()
  .trim()
  .min(1, "Enter a website URL.")
  .transform((s) => (s.includes("://") ? s : "https://" + s))
  .pipe(
    z.url({ protocol: /^https?$/, error: "Enter a valid public website URL." }),
  );
export function PublicAuditTool({ kind }: { kind: string }) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<{ url: string }>();
  const [token, setToken] = useState(""),
    [job, setJob] = useState<Job | null>(null),
    [message, setMessage] = useState(""),
    [sample, showSample] = useState(false),
    [poll, setPoll] = useState(0);
  useEffect(() => {
    if (!token) return;
    const ctl = new AbortController();
    let handle: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function check() {
      try {
        const res = await fetch("/api/public/audits/" + token, {
          cache: "no-store",
          signal: ctl.signal,
        });
        const data = await res.json();
        if (!res.ok)
          throw new Error(data.error || "The report could not be loaded.");
        setJob(data.data);
        if (["queued", "running", "processing"].includes(data.data.status)) {
          if (++attempts < 150) handle = setTimeout(check, 2000);
          else
            setMessage(
              "This audit is still in the queue. Check its status again below.",
            );
        }
      } catch (e) {
        if (!ctl.signal.aborted)
          setMessage(
            e instanceof Error ? e.message : "Check your connection and retry.",
          );
      }
    }
    check();
    return () => {
      ctl.abort();
      clearTimeout(handle);
    };
  }, [token, poll]);
  async function submit({ url }: { url: string }) {
    const parsed = urlSchema.safeParse(url);
    if (!parsed.success) {
      setError("url", { message: parsed.error.issues[0].message });
      return;
    }
    setMessage("");
    setJob(null);
    setToken("");
    try {
      const res = await fetch("/api/public/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: parsed.data, kind }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to start the audit.");
      setJob({ status: "queued" });
      setToken(data.data.token);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to start the audit.");
    }
  }
  return (
    <div className="tool-card">
      <div className="tool-card-heading">
        <ScanSearch size={21} />
        <h2>Analyze a website</h2>
      </div>
      <form onSubmit={handleSubmit(submit)}>
        <label className="tool-field">
          Public website URL
          <input
            placeholder="https://your-prospect.com"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={!!errors.url}
            aria-describedby={errors.url ? "website-error" : undefined}
            type="text"
            autoComplete="url"
            {...register("url")}
          />
        </label>
        {errors.url && (
          <p role="alert" id="website-error">
            {errors.url.message}
          </p>
        )}
        <button
          disabled={
            isSubmitting ||
            !!(
              token &&
              job &&
              ["queued", "running"].includes(job.status) &&
              !message
            )
          }
          className="pa-btn pa-btn-primary"
          type="submit"
        >
          Run free analysis
        </button>
      </form>
      {message && (
        <div role="alert" className="tool-status">
          {message}
          {token && (
            <button
              onClick={() => {
                setMessage("");
                setPoll(poll + 1);
              }}
            >
              Check status
            </button>
          )}
        </div>
      )}
      {job && (
        <div className="tool-status" aria-live="polite">
          {job.status === "completed" && job.result ? (
            <>
              <h3>Website findings</h3>
              <p>{job.result.recommendations?.summary}</p>
              <dl className="public-facts">
                {job.result.facts?.map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p>
                Opportunity score <b>{job.result.score?.total} / 100</b>
              </p>
              {job.result.findings?.map((f) => (
                <details key={f.id}>
                  <summary>{f.title}</summary>
                  <p>{f.evidence}</p>
                  <p>{f.recommendation}</p>
                </details>
              ))}
              {job.result.limitations?.map((s) => (
                <p key={s}>{s}</p>
              ))}
            </>
          ) : job.status === "failed" ? (
            <span>
              {job.error || "The worker could not complete this analysis."}
            </span>
          ) : (
            <span className="loading-line">
              <LoaderCircle size={16} />
              Audit {job.status}. This page will update automatically.
            </span>
          )}
        </div>
      )}
      <button onClick={() => showSample(true)} className="text-action">
        <MapPin size={14} /> View an illustrative sample instead
      </button>
      {sample && (
        <SampleReport
          item={examples[kind === "landing-page-grader" ? 1 : 0]}
          onClose={() => showSample(false)}
        />
      )}
    </div>
  );
}
export function ContactForm() {
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const d = await r.json();
      setStatus(
        r.ok
          ? "Your message has been sent."
          : d.error || "Unable to send your message.",
      );
      if (r.ok) form.reset();
    } catch {
      setStatus(
        "Unable to send your message. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send} className="tool-card contact-form">
      <label>
        Your email
        <input
          type="email"
          autoComplete="email"
          placeholder="you@agency.com"
          name="email"
          required
          maxLength={254}
        />
      </label>
      <label>
        Message
        <textarea
          required
          name="message"
          placeholder="Tell us what you need help with…"
          rows={5}
          minLength={10}
          maxLength={3000}
        />
      </label>
      <button className="pa-btn pa-btn-primary" disabled={busy}>
        {busy ? "Sending…" : "Send message"}
      </button>
      <p role="status">{status}</p>
    </form>
  );
}

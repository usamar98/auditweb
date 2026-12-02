"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "./client";
import { useWorkspace } from "./shell";
import { Heading, Panel, Field, useTask } from "./ui";
export function AdOpportunities() {
  const { data, reload } = useWorkspace(),
    task = useTask(),
    [report, setReport] = useState<{
      basis: string;
      summary: string;
      signals: { label: string; value: string }[];
    } | null>(null);
  const [prospect, setProspect] = useState(data.prospects[0]?.id || "");
  const records = (data.evidence ?? []).filter((e) => e.confirmed);
  return (
    <>
      <Heading
        title="Ad opportunities"
        description="Compare a public ad with its landing page and keep dated evidence beside the prospect."
      />
      <Panel title="Review an advertisement">
        {!data.prospects.length ? (
          <Link href="/dashboard/discover">Find a prospect first</Link>
        ) : (
          <form
            className="wk-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void task.run(async () => {
                setReport(
                  await api("/api/workspace/ad-opportunities", {
                    prospectId: prospect,
                    source: f.get("source"),
                    copy: f.get("copy"),
                    landingUrl: f.get("landingUrl"),
                    landingText: f.get("landingText"),
                    confirmed: f.has("confirmed"),
                  }),
                );
                reload();
                return "Review saved to the prospect.";
              });
            }}
          >
            <Field label="Business">
              <select
                value={prospect}
                onChange={(e) => {
                  setProspect(e.target.value);
                  setReport(null);
                }}
              >
                {data.prospects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="wk-two">
              <Field label="Public ad or transparency record">
                <input type="url" name="source" required />
              </Field>
              <Field label="Landing page URL">
                <input
                  key={prospect}
                  type="url"
                  name="landingUrl"
                  defaultValue={
                    data.prospects.find((p) => p.id === prospect)?.url || ""
                  }
                  required
                />
              </Field>
            </div>
            <Field label="Advertisement text">
              <textarea name="copy" required minLength={3} maxLength={3000} />
            </Field>
            <Field
              label="Landing page text"
              hint="Paste the text if this specific landing page has no completed audit."
            >
              <textarea name="landingText" maxLength={16000} />
            </Field>
            <label className="wk-check">
              <input name="confirmed" type="checkbox" />I checked the public
              source today and it shows an active advertisement.
            </label>
            <button className="wk-primary" disabled={task.busy}>
              Save analysis
            </button>
            {task.feedback}
          </form>
        )}
      </Panel>
      {report && (
        <Panel title={report.basis}>
          <p>{report.summary}</p>
          <dl>
            {report.signals.map((s) => (
              <div key={s.label}>
                <dt>
                  <strong>{s.label}</strong>
                </dt>
                <dd>{s.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}
      <Panel title="Confirmed observations">
        {records.length ? (
          records.map((e) => (
            <p key={e.id}>
              <Link href={"/dashboard/prospects/" + e.prospect_id}>
                {data.prospects.find((p) => p.id === e.prospect_id)?.name ||
                  "Open prospect"}
              </Link>{" "}
              · {new Date(e.observed_at).toLocaleDateString()} ·{" "}
              <a href={e.source} rel="noreferrer" target="_blank">
                Original evidence
              </a>
            </p>
          ))
        ) : (
          <p>
            Verified public advertising observations will appear here. An
            analytics tag alone does not establish that an ad is running.
          </p>
        )}
      </Panel>
    </>
  );
}

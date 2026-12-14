"use client";
import { useState } from "react";
import type { Prospect } from "../workspace/types";
import { Badge, Field, Submit, useTask } from "../workspace/ui";
import { action, dateLabel, label, safeHttp } from "../workspace/client";
import { useWorkspace } from "../workspace/shell";

export function AdvertisingEvidence({ p }: { p: Prospect }) {
  const [relevance, setRelevance] = useState<{
    matched: string[];
    absent: string[];
    observedAt: string;
    pageUrl: string;
    summary: string;
  } | null>(null);
  const comparison = useTask();

  const { data, reload } = useWorkspace(),
    task = useTask();
  return (
    <details className="wk-panel ld-ad-evidence">
      <summary>Advertising evidence &amp; landing page</summary>
      {data.evidence
        ?.filter((e) => e.prospect_id === p.id)
        .map((e) => (
          <div className="wk-rec" key={e.id}>
            <Badge>
              {e.confirmed ? "Manually confirmed" : "Source to review"}
            </Badge>
            <p>{e.evidence}</p>
            <small>
              {dateLabel(e.observed_at)} · {label(e.confidence)} confidence ·{" "}
              <a href={safeHttp(e.source)} target="_blank" rel="noreferrer">
                Source ↗
              </a>
            </small>
          </div>
        ))}
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          void task.run(async () => {
            await action("ad-evidence", {
              prospectId: p.id,
              sourceUrl: f.get("sourceUrl"),
              evidence: f.get("evidence"),
              confirmed: f.has("confirmed"),
            });
            reload();
            form.reset();
            return "Advertising observation saved.";
          });
        }}
      >
        <Field label="Ad transparency or public evidence URL">
          <input type="url" name="sourceUrl" required placeholder="https://" />
        </Field>
        <Field label="Observed advertising evidence">
          <textarea
            rows={2}
            name="evidence"
            required
            placeholder="Describe the ad and where you observed it."
          />
        </Field>
        <label className="wk-check">
          <input type="checkbox" name="confirmed" />I verified active
          advertising from this source.
        </label>
        <div>
          <Submit busy={task.busy}>Save advertising observation</Submit>
        </div>
      </form>
      <h3 className="wk-subtitle">Ad copy and landing page</h3>
      <form
        className="wk-form"
        onSubmit={(event) => {
          event.preventDefault();
          const adCopy = String(
            new FormData(event.currentTarget).get("adCopy") || "",
          );
          void comparison.run(async () => {
            setRelevance(
              await action<NonNullable<typeof relevance>>(
                "advertising-review",
                { prospectId: p.id, adCopy },
              ),
            );
            reload();
          });
        }}
      >
        <Field
          label="Ad copy"
          hint="Compare the wording with this prospect’s latest completed website audit."
        >
          <textarea
            name="adCopy"
            required
            minLength={10}
            maxLength={3000}
            rows={3}
          />
        </Field>
        <div>
          <Submit busy={comparison.busy}>Compare wording</Submit>
        </div>
        {comparison.feedback}
      </form>
      {relevance && (
        <div className="wk-section-edit">
          <strong>Term overlap</strong>
          <p>{relevance.summary}</p>
          <p>Matched terms · {relevance.matched.join(", ") || "None"}</p>
          <p>
            Terms unobserved on the landing page ·{" "}
            {relevance.absent.join(", ") || "None"}
          </p>
          <small>
            {dateLabel(relevance.observedAt)} ·{" "}
            <a
              href={safeHttp(relevance.pageUrl)}
              target="_blank"
              rel="noreferrer"
            >
              Observed page ↗
            </a>
          </small>
          <small>
            This comparison measures wording overlap. Advertising confirmation
            requires separate evidence.
          </small>
        </div>
      )}

      {task.feedback}
    </details>
  );
}

"use client";
import { useState } from "react";
import { api } from "@/components/workspace/client";
import { Field, Panel, Submit, useTask } from "@/components/workspace/ui";
import type { Concept } from "@/components/workspace/types";
import { conceptHtml } from "@/lib/sales/concept-html";
export function DesignTools({
  id,
  auditId,
  name,
  content,
  onChoose,
}: {
  id: string;
  auditId: string;
  name: string;
  content: Concept;
  onChoose: (c: Concept) => void;
}) {
  const task = useTask(),
    [candidate, setCandidate] = useState<Concept | null>(null),
    [url, setUrl] = useState("");
  return (
    <Panel title="Concept alternatives and sharing">
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void task.run(async () => {
            setCandidate(
              await api<Concept>("/api/sales/design", {
                auditId,
                ...Object.fromEntries(f),
              }),
            );
          });
        }}
      >
        <div className="wk-two">
          <Field label="Design direction">
            <select name="direction">
              <option value="inquiry">Lead with an inquiry</option>
              <option value="services">Lead with services</option>
            </select>
          </Field>
          <Field label="Service to feature">
            <input
              name="service"
              maxLength={150}
              placeholder="Use the industry template"
            />
          </Field>
          <Field label="Audience">
            <input
              name="audience"
              maxLength={150}
              placeholder="Who does this business serve?"
            />
          </Field>
          <Field label="Desired action">
            <input
              name="conversion"
              maxLength={150}
              placeholder="Request an estimate"
            />
          </Field>
        </div>
        <div>
          <Submit busy={task.busy}>Preview alternative</Submit>
        </div>
      </form>
      {candidate && (
        <div className="wk-alert">
          <strong>{candidate.headline}</strong>
          <p>{candidate.description}</p>
          <button
            className="wk-secondary"
            type="button"
            onClick={() => {
              onChoose(candidate);
              setCandidate(null);
            }}
          >
            Use in editor
          </button>
        </div>
      )}
      <p className="wk-note">
        The public link shows the latest saved concept. Creating a new link
        replaces the old one.
      </p>
      <div className="wk-inline">
        <button
          className="wk-secondary"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              const r = await api<{ url: string }>("/api/sales/preview", {
                id,
                action: "share",
              });
              setUrl(r.url);
            })
          }
        >
          Create preview link
        </button>
        <button
          className="wk-secondary"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              await api("/api/sales/preview", { id, action: "revoke" });
              setUrl("");
              return "Preview link revoked.";
            })
          }
        >
          Revoke preview link
        </button>
        <button
          className="wk-secondary"
          onClick={() => {
            const href = URL.createObjectURL(
              new Blob([conceptHtml(content, name)], { type: "text/html" }),
            );
            const link = document.createElement("a");
            link.href = href;
            link.download = "proposed-website.html";
            link.click();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
          }}
        >
          Download concept HTML
        </button>
      </div>
      {url && (
        <Field label="Public concept preview">
          <input
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
          />
        </Field>
      )}
      {task.feedback}
    </Panel>
  );
}

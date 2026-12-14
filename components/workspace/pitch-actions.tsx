"use client";
import { LeadLink as Link } from "./lead-navigation";
import { useState } from "react";
import { supportedStages } from "@/lib/research/intelligence";
import { action, api } from "./client";
import { useWorkspace } from "./shell";
import { Field, Submit, useTask } from "./ui";
import type { Proposal } from "./types";

type Props = {
  children: React.ReactNode;
  proposal: Proposal;
  outreach?: { id: string; body: string } | null;
  followUpAt?: string | null;
  stage?: string;
};
export function PitchActions({
  proposal: p,
  outreach,
  followUpAt,
  stage,
  children,
}: Props) {
  const { reload } = useWorkspace();
  const [view, setView] = useState<"Proposal" | "Outreach" | "Deal">(
    "Proposal",
  );
  const [draft, setDraft] = useState(outreach?.body || "");
  const message = useTask(),
    pipeline = useTask();
  return (
    <>
      <section className="wk-panel wk-pitch-actions" aria-label="Pitch tools">
        <nav className="wk-tabs" aria-label="Pitch sections">
          <button
            aria-pressed={view === "Proposal"}
            onClick={() => setView("Proposal")}
          >
            Proposal
          </button>
          {outreach && (
            <button
              aria-pressed={view === "Outreach"}
              onClick={() => setView("Outreach")}
            >
              Outreach
            </button>
          )}
          {p.prospect_id && (
            <button
              aria-pressed={view === "Deal"}
              onClick={() => setView("Deal")}
            >
              Deal & follow-up
            </button>
          )}
          {p.audit_id && (
            <Link href={"/dashboard/audits/" + p.audit_id}>Audit ↗</Link>
          )}
          {p.redesign_id && (
            <Link href={"/dashboard/redesigns/" + p.redesign_id}>
              Redesign ↗
            </Link>
          )}
          {p.audit_id && (
            <Link href={"/dashboard/videos?auditId=" + p.audit_id}>
              Video ↗
            </Link>
          )}
        </nav>
        {outreach && (
          <div hidden={view !== "Outreach"}>
            <div className="wk-form">
              <Field
                label="Private outreach draft"
                hint="Review before sharing. This message stays separate from the public proposal."
              >
                <textarea
                  rows={7}
                  value={draft}
                  maxLength={20000}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </Field>
              <div className="wk-inline">
                <button
                  className="wk-primary"
                  disabled={message.busy || !draft.trim()}
                  onClick={() =>
                    message.run(async () => {
                      await api("/api/sales/drafts", {
                        id: outreach.id,
                        draft,
                      });
                      return "Draft saved.";
                    })
                  }
                >
                  Save draft
                </button>
                <button
                  className="wk-secondary"
                  disabled={message.busy || !draft.trim()}
                  onClick={() =>
                    message.run(async () => {
                      await navigator.clipboard.writeText(draft);
                      return "Draft copied.";
                    })
                  }
                >
                  Copy draft
                </button>
              </div>
              {message.feedback}
            </div>
          </div>
        )}
        {p.prospect_id && (
          <div hidden={view !== "Deal"}>
            <form
              key={(stage ?? "") + (followUpAt ?? "")}
              className="wk-form"
              onSubmit={(e) => {
                e.preventDefault();
                const values = new FormData(e.currentTarget),
                  date = values.get("date");
                void pipeline.run(async () => {
                  await action("prospect-update", {
                    id: p.prospect_id,
                    status: values.get("stage"),
                    ...(String(date || "") === (followUpAt?.slice(0, 10) || "")
                      ? {}
                      : {
                          follow_up_at: date
                            ? new Date(date + "T12:00:00Z").toISOString()
                            : null,
                        }),
                  });
                  reload();
                  if (["Won", "Lost"].includes(String(values.get("stage"))))
                    return "Deal closed. Reminders stopped.";
                  return date
                    ? "Deal updated and follow-up scheduled."
                    : "Deal updated.";
                });
              }}
            >
              <div className="wk-two">
                <Field label="Pipeline stage">
                  <select name="stage" defaultValue={stage}>
                    {supportedStages.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Follow-up date">
                  <input
                    type="date"
                    name="date"
                    defaultValue={followUpAt?.slice(0, 10)}
                  />
                </Field>
              </div>
              <div className="wk-inline">
                <Submit busy={pipeline.busy}>Update deal</Submit>
                <Link
                  href={"/dashboard/prospects/" + p.prospect_id}
                  className="wk-text-link"
                >
                  View prospect
                </Link>
              </div>
              {pipeline.feedback}
            </form>
          </div>
        )}
      </section>
      <div hidden={view !== "Proposal"} className="wk-pitch-editor">
        {children}
      </div>
    </>
  );
}

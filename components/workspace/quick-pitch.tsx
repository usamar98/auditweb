"use client";

import { useEffect, useRef, useState } from "react";
import { useLeadResearch } from "./lead-research";
import { useLeadRouter, LeadLink as Link } from "./lead-navigation";
import { FilePenLine, X } from "lucide-react";
import type { Opportunity } from "@/lib/discovery/types";
import { templates, type SalesTemplate } from "@/lib/sales/types";
import { action, dateLabel } from "./client";
import { Field, Loading, Panel, Submit, useResource, useTask } from "./ui";
import { useWorkspace } from "./shell";

type Target = {
  prospectId?: string | null;
  name: string;
  website: string | null;
  opportunity?: Opportunity;
  recommendation?: SalesTemplate;
  reason?: string;
};

export function QuickPitch({
  disabled,
  ...target
}: Target & { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="wk-primary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <FilePenLine size={15} aria-hidden="true" />
        Create pitch
      </button>
      {open && <PitchDialog {...target} close={() => setOpen(false)} />}
    </>
  );
}

function PitchDialog({
  prospectId,
  name,
  website,
  opportunity,
  recommendation,
  reason,
  close,
}: Target & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef({ key: "", id: "" });
  const router = useLeadRouter();
  const research = useLeadResearch();
  const checkContacts = Boolean(
    research.enabled &&
    website &&
    !prospectId &&
    !opportunity?.contacts?.some((c) => c.kind === "email"),
  );
  const { data, reload } = useWorkspace();
  const task = useTask();
  const currency = data.branding?.currency || "USD";
  const existing =
    prospectId ||
    (website && data.prospects.find((p) => p.url === website)?.id);
  const audit =
    website && existing
      ? data.audits?.find(
          (a) =>
            a.prospect_id === existing &&
            a.url === website &&
            ["completed", "queued", "running"].includes(a.status),
        )
      : null;
  const maxCredits = !website || audit ? 0 : 1;
  // A fresh search may have found contacts since this business was shortlisted.
  // Use the signed result so the proposal can reuse those contacts after review.
  const refreshContacts = !!(
    prospectId &&
    opportunity?.saveToken &&
    opportunity.contacts?.length &&
    opportunity.url === website
  );
  const credits = Math.max(0, data.credits.allowance + data.credits.extra);
  const service = !website
    ? "New website development"
    : recommendation || "Website redesign";
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="wk-pitch-dialog"
      aria-label={"Create pitch for " + name}
      onCancel={(e) => {
        e.preventDefault();
        if (!task.busy) close();
      }}
    >
      <div className="wk-pitch-title">
        <div>
          <small>Private pitch</small>
          <h2>{name}</h2>
        </div>
        <button
          type="button"
          className="wk-icon"
          aria-label="Close pitch"
          onClick={close}
          disabled={task.busy}
        >
          <X size={18} />
        </button>
      </div>
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          void task.run(async () => {
            const options = {
              template: values.get("template"),
              price:
                values.get("price") === "" ? null : Number(values.get("price")),
              timeline: values.get("timeline"),
              currency,
            };
            const key = JSON.stringify(options);
            if (key !== pending.current.key)
              pending.current = { key, id: crypto.randomUUID() };
            const result = await action<{
              id: string;
              proposalId: string | null;
              prospectId?: string;
            }>("quick-pitch", {
              id: pending.current.id,
              ...(prospectId && !refreshContacts
                ? { prospectId }
                : { opportunity }),
              website,
              ...(!website && {
                confirmedNewSite: values.has("confirmedNewSite"),
              }),
              options,
              maxCredits,
            });
            if (checkContacts && result.prospectId)
              await research.check(result.prospectId);
            reload();
            router.push(
              result.proposalId
                ? "/dashboard/proposals/" + result.proposalId
                : "/dashboard/proposals?preparing=" + result.id,
            );
            close();
          });
        }}
      >
        {reason && <p className="wk-note">{reason}</p>}
        {!website && (
          <label className="wk-check">
            <input type="checkbox" name="confirmedNewSite" required />I checked
            for an existing website and want to propose a new site.
          </label>
        )}
        <Field label="Service">
          {website ? (
            <select name="template" defaultValue={service}>
              {templates.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          ) : (
            <input readOnly name="template" value={service} />
          )}
        </Field>
        <div className="wk-two">
          <Field label={"Project price (" + currency + ")"}>
            <input
              type="number"
              name="price"
              min="0"
              max="1000000000000"
              step="0.01"
              placeholder="Decide later"
              defaultValue={data.preferences.averageProjectValue || ""}
            />
          </Field>
          <Field label="Delivery timeline">
            <input name="timeline" maxLength={300} placeholder="e.g. 3 weeks" />
          </Field>
        </div>
        <div className="wk-pitch-summary">
          <strong>
            {!website
              ? "0 credits · No website audit"
              : audit
                ? "0 credits · Reuse " +
                  (audit.status === "completed"
                    ? "audit from " + dateLabel(audit.created_at)
                    : "audit in progress")
                : "Up to 1 audit credit · " + credits + " available"}
          </strong>
          {website && <small>{website}</small>}
          <p>
            {!prospectId && "Save this lead to your pipeline. "}
            {checkContacts &&
              "Check public contacts using one daily check unless recently checked. "}
            {refreshContacts &&
              "Save the published contact details with this lead. "}
            {website
              ? "Use the audit to prepare a homepage concept, proposal and outreach draft."
              : "Prepare a new website proposal and a message asking about their current setup."}{" "}
            You decide when to share.
          </p>
        </div>
        {task.feedback}
        <div className="wk-inline">
          {maxCredits > credits ? (
            <Link href="/dashboard/billing" className="wk-secondary">
              Get audit credits
            </Link>
          ) : (
            <Submit busy={task.busy}>Generate private pitch</Submit>
          )}
          <button
            className="wk-text-link"
            type="button"
            disabled={task.busy}
            onClick={close}
          >
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

type PendingPitch = {
  id: string;
  prospect_id: string;
  proposal_id: string | null;
  audit_id: string | null;
  prospects: { name: string };
  website_audits: { status: string } | null;
};

export function PendingPitches({ request }: { request?: string }) {
  const [poll, setPoll] = useState(Boolean(request));
  const view = useResource<PendingPitch[]>(
    "/api/workspace/quick-pitches" +
      (request ? "?request=" + encodeURIComponent(request) : ""),
    poll ? 5000 : 0,
  );
  const router = useLeadRouter(),
    task = useTask();
  const { reload } = useWorkspace();
  const ready = request && view.data?.[0]?.proposal_id;
  const wasWaiting = useRef(false);
  const waiting = view.data?.some(
    (row) =>
      row.audit_id &&
      !row.proposal_id &&
      row.website_audits?.status !== "failed",
  );
  useEffect(() => {
    if (ready) {
      reload();
      router.replace("/dashboard/proposals/" + ready);
    }
  }, [ready, reload, router]);
  useEffect(() => {
    if (wasWaiting.current && !waiting && !request) reload();
    wasWaiting.current = !!waiting;
  }, [waiting, reload, request]);
  if (view.data && !!waiting !== poll) setPoll(!!waiting);
  if (!view.data)
    return request ? <Loading error={view.error} retry={view.reload} /> : null;
  if (!view.data.length) return null;
  return (
    <Panel title="Pitch progress">
      {view.data.map((row) => {
        const status = row.website_audits?.status;
        return (
          <div className="wk-pitch-progress" key={row.id}>
            <Link
              className="wk-record"
              href={"/dashboard/prospects/" + row.prospect_id}
            >
              {row.prospects.name}
            </Link>
            {row.proposal_id ? (
              <Link
                className="wk-text-link"
                href={"/dashboard/proposals/" + row.proposal_id}
              >
                Review private pitch
              </Link>
            ) : status === "failed" ? (
              <Link
                className="wk-text-link"
                href={"/dashboard/audits/" + row.audit_id}
              >
                Audit failed · Review details
              </Link>
            ) : !status || status === "completed" ? (
              <button
                className="wk-secondary"
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    const r = await action<{ proposalId: string | null }>(
                      "retry-pitch",
                      { id: row.id },
                    );
                    if (r.proposalId) {
                      reload();
                      router.push("/dashboard/proposals/" + r.proposalId);
                    }
                  })
                }
              >
                Finish drafts · 0 credits
              </button>
            ) : (
              <span role="status">
                Audit {status} · Your pitch will be saved here automatically.
                You can leave this page.
              </span>
            )}
          </div>
        );
      })}
      {task.feedback}
    </Panel>
  );
}

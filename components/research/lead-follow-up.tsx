"use client";

import { action, dateLabel } from "../workspace/client";
import { Field, Submit, useTask } from "../workspace/ui";
import { useWorkspace } from "../workspace/shell";
import type { Prospect } from "../workspace/types";

export function LeadFollowUp({
  p,
  refresh,
}: {
  p: Prospect;
  refresh: () => void;
}) {
  const task = useTask();
  const { reload } = useWorkspace();
  const closed = ["Won", "Lost"].includes(p.status);
  const update = (
    changes: { status?: string; follow_up_at?: string | null },
    message: string,
  ) =>
    task.run(async () => {
      await action("prospect-update", { id: p.id, ...changes });
      refresh();
      reload();
      return message;
    });
  if (closed)
    return <p className="wk-note">This deal is closed. Follow-ups are off.</p>;
  return (
    <div className="ld-follow">
      <strong>
        {p.follow_up_at
          ? "Follow-up · " + dateLabel(p.follow_up_at)
          : "Follow-up reminder"}
      </strong>
      <form
        className="wk-inline wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const date = new FormData(e.currentTarget).get("date");
          void update(
            {
              follow_up_at: date
                ? new Date(date + "T12:00:00Z").toISOString()
                : null,
            },
            "Reminder updated.",
          );
        }}
      >
        <Field label="Follow-up date">
          <input
            key={p.follow_up_at}
            type="date"
            name="date"
            defaultValue={p.follow_up_at?.slice(0, 10)}
          />
        </Field>
        <Submit busy={task.busy}>Update follow-up</Submit>
      </form>
      <div className="wk-inline">
        {p.status !== "Replied" && (
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              update(
                { status: "Replied" },
                "Reply recorded. Automatic follow-up stopped.",
              )
            }
          >
            Mark replied
          </button>
        )}
        {p.follow_up_at && (
          <button
            className="wk-text-link"
            disabled={task.busy}
            onClick={() => update({ follow_up_at: null }, "Reminder cleared.")}
          >
            Clear reminder
          </button>
        )}
      </div>
      {task.feedback}
    </div>
  );
}

export function MonitorLead({ p }: { p: Prospect }) {
  const { data, reload } = useWorkspace();
  const task = useTask();
  const existing = data.monitoring?.find((m) => m.prospect_id === p.id);
  if (!p.url || data.workspace.plan !== "agency") return null;
  return (
    <details className="wk-panel ld-monitor">
      <summary>
        Website monitoring
        {existing?.active ? " · Every " + existing.interval_days + " days" : ""}
      </summary>
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const days = Number(new FormData(e.currentTarget).get("days"));
          void task.run(async () => {
            await action("monitoring", {
              prospectId: p.id,
              intervalDays: days,
              active: true,
            });
            reload();
            return "Schedule saved. You can pause it in Alerts.";
          });
        }}
      >
        <p className="wk-note">
          This uses a website monitoring slot. Review updates in Alerts.
        </p>
        <Field label="Check every">
          <select name="days" defaultValue={existing?.interval_days ?? 7}>
            {[1, 7, 14, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "day" : "days"}
              </option>
            ))}
          </select>
        </Field>
        <div>
          <Submit busy={task.busy}>
            {existing?.active ? "Update schedule" : "Enable monitoring"}
          </Submit>
        </div>
        {task.feedback}
      </form>
    </details>
  );
}

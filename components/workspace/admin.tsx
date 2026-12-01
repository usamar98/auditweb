"use client";
import Link from "next/link";
import { useState } from "react";
import {
  useResource,
  useTask,
  Heading,
  Panel,
  Submit,
  Field,
  Table,
  Metric,
  Loading,
} from "./ui";
import { api, dateLabel, label } from "./client";
import { Brand } from "@/components/brand";
type Row = Record<string, string | number | boolean | null>;
interface AdminState {
  users: Row[];
  subscriptions: Row[];
  payments: Row[];
  jobs: Row[];
  usage: Row[];
  transactions: Row[];
  plans: Row[];
  metrics: Record<string, number>;
  health: Record<string, string | boolean>;
}
const sections = [
  "overview",
  "users",
  "subscriptions",
  "jobs",
  "usage",
  "system",
];
export function Admin({ section = "overview" }: { section?: string }) {
  const [page, setPage] = useState(1);
  const view = useResource<AdminState>("/api/admin?page=" + page),
    task = useTask(),
    d = view.data;
  async function post(payload: unknown) {
    await api("/api/admin", payload);
    view.reload();
    return "Change saved to the audit log.";
  }
  function grid(rows: Row[], fields: string[]) {
    const show = (row: Row, field: string) => {
      const value = row[field];
      if (field.endsWith("_at")) return dateLabel(String(value || ""));
      if (
        (field === "amount" || field === "refunded") &&
        typeof value === "number" &&
        typeof row.currency === "string"
      ) {
        const money = new Intl.NumberFormat("en", {
          style: "currency",
          currency: row.currency,
        });
        return money.format(
          value / 10 ** (money.resolvedOptions().maximumFractionDigits ?? 2),
        );
      }
      return String(value ?? "—");
    };
    return rows.length ? (
      <Table head={fields.map(label)}>
        {rows.map((r, i) => (
          <tr key={String(r.id ?? i)}>
            {fields.map((k) => (
              <td key={k}>{show(r, k)}</td>
            ))}
          </tr>
        ))}
      </Table>
    ) : (
      <p className="wk-note">No records.</p>
    );
  }
  return (
    <main className="wk-admin">
      <header>
        <Link href="/">
          <Brand />
        </Link>
        <Link className="wk-secondary" href="/dashboard">
          Agency workspace
        </Link>
      </header>
      <nav className="wk-tabs">
        {sections.map((s) => (
          <Link
            key={s}
            aria-current={s === section ? "page" : undefined}
            href={"/admin" + (s === "overview" ? "" : "/" + s)}
          >
            {label(s)}
          </Link>
        ))}
      </nav>
      <Heading title={"Administration · " + label(section)} />
      {task.feedback}
      {!d ? (
        <Loading error={view.error} retry={view.reload} />
      ) : (
        <>
          {section === "overview" && (
            <>
              <div className="wk-metrics">
                {Object.entries(d.metrics).map(([k, v]) => (
                  <Metric
                    key={k}
                    label={label(k).replace(/([a-z])([A-Z])/g, "$1 $2")}
                    value={
                      k === "revenue" || k === "refunds"
                        ? new Intl.NumberFormat("en", {
                            style: "currency",
                            currency: "USD",
                          }).format(v / 100)
                        : v
                    }
                  />
                ))}
              </div>
              <Panel title="Recent payments">
                {grid(d.payments, [
                  "kind",
                  "amount",
                  "currency",
                  "refunded",
                  "created_at",
                ])}
              </Panel>
            </>
          )}
          {section === "users" && (
            <>
              <Panel title="Registered accounts">
                <Table head={["Email", "Created", "Status", "Action"]}>
                  {d.users.map((u) => (
                    <tr key={String(u.id)}>
                      <td>{u.email}</td>
                      <td>{dateLabel(String(u.created_at))}</td>
                      <td>{u.suspended ? "Suspended" : "Active"}</td>
                      <td>
                        <button
                          className="wk-secondary"
                          disabled={task.busy}
                          onClick={() =>
                            task.run(() =>
                              post({
                                action: "suspend",
                                userId: u.id,
                                suspended: !u.suspended,
                              }),
                            )
                          }
                        >
                          {u.suspended ? "Restore" : "Suspend"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </Table>
              </Panel>
              <Panel title="Adjust package credits">
                <form
                  className="wk-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void task.run(() =>
                      post({
                        action: "credits",
                        workspaceId: f.get("workspaceId"),
                        amount: Number(f.get("amount")),
                        reason: f.get("reason"),
                        requestId: crypto.randomUUID(),
                      }),
                    );
                  }}
                >
                  <Field label="Workspace ID">
                    <input name="workspaceId" required />
                  </Field>
                  <Field label="Credit adjustment">
                    <input type="number" step="1" name="amount" required />
                  </Field>
                  <Field label="Reason for adjustment">
                    <input name="reason" required />
                  </Field>
                  <div>
                    <Submit busy={task.busy}>Apply adjustment</Submit>
                  </div>
                </form>
              </Panel>
            </>
          )}
          {section === "subscriptions" && (
            <>
              <Panel title="Subscriptions">
                {grid(d.subscriptions, [
                  "workspace_id",
                  "plan_id",
                  "status",
                  "expires_at",
                ])}
              </Panel>
              <Panel title="Plan entitlements">
                {d.plans.map((p) => (
                  <form
                    key={String(p.id)}
                    className="wk-form wk-section-edit"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void task.run(() =>
                        post({
                          action: "plan",
                          id: p.id,
                          ...Object.fromEntries(
                            [...f].map(([k, v]) => [k, Number(v)]),
                          ),
                        }),
                      );
                    }}
                  >
                    <h3>{label(String(p.id))}</h3>
                    <div className="wk-two">
                      {[
                        "package_limit",
                        "monitor_limit",
                        "prospect_limit",
                        "discovery_limit",
                      ].map((k) => (
                        <Field key={k} label={label(k)}>
                          <input
                            type="number"
                            min="0"
                            name={k}
                            defaultValue={Number(p[k])}
                            required
                          />
                        </Field>
                      ))}
                    </div>
                    <div>
                      <Submit busy={task.busy}>Update plan</Submit>
                    </div>
                  </form>
                ))}
              </Panel>
            </>
          )}
          {section === "jobs" && (
            <Panel title="Background jobs">
              <Table
                head={["Job ID", "Status", "Attempts", "Created", "Action"]}
              >
                {d.jobs.map((j) => (
                  <tr key={String(j.id)}>
                    <td>{j.id}</td>
                    <td>{j.status}</td>
                    <td>{j.attempts}</td>
                    <td>{dateLabel(String(j.created_at))}</td>
                    <td>
                      {j.status === "failed" && (
                        <button
                          className="wk-secondary"
                          disabled={task.busy}
                          onClick={() =>
                            task.run(() =>
                              post({ action: "retry", jobId: j.id }),
                            )
                          }
                        >
                          Retry job
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            </Panel>
          )}
          {section === "usage" && (
            <>
              <Panel title="Provider usage">
                {grid(d.usage, [
                  "provider",
                  "operation",
                  "units",
                  "created_at",
                ])}
              </Panel>
              <Panel title="Credit ledger">
                {grid(d.transactions, [
                  "workspace_id",
                  "amount",
                  "source",
                  "created_at",
                ])}
              </Panel>
            </>
          )}
          {section === "system" && (
            <>
              <Panel title="Integration status">
                {Object.entries(d.health).map(([k, v]) => (
                  <div className="wk-health" key={k}>
                    <strong>{label(k)}</strong>
                    <span>
                      {v === true
                        ? "Configured"
                        : v === false
                          ? "Unavailable"
                          : v}
                    </span>
                  </div>
                ))}
              </Panel>
              <Panel title="Workspace announcement">
                <form
                  className="wk-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void task.run(() =>
                      post({
                        action: "announcement",
                        message: f.get("message"),
                      }),
                    );
                  }}
                >
                  <Field label="Message">
                    <textarea name="message" required rows={3} />
                  </Field>
                  <div>
                    <Submit busy={task.busy}>Publish announcement</Submit>
                  </div>
                </form>
              </Panel>
            </>
          )}
          {section !== "system" &&
            (page > 1 ||
              [
                d.users,
                d.subscriptions,
                d.payments,
                d.jobs,
                d.usage,
                d.transactions,
              ].some((rows) => rows.length === 100)) && (
              <div className="wk-inline">
                <button
                  className="wk-secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous page
                </button>
                <small>Page {page}</small>
                <button
                  className="wk-secondary"
                  disabled={
                    ![
                      d.users,
                      d.subscriptions,
                      d.payments,
                      d.jobs,
                      d.usage,
                      d.transactions,
                    ].some((rows) => rows.length === 100)
                  }
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next page
                </button>
              </div>
            )}
        </>
      )}
    </main>
  );
}

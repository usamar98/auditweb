"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CreditCard, Palette, Plus } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { useWorkspace } from "./shell";
import { action, authClient, dateLabel, label } from "./client";
import {
  Heading,
  Panel,
  Field,
  Submit,
  Table,
  Badge,
  Metric,
  Empty,
  useTask,
} from "./ui";
import { ActivityFeed } from "./overview";
import { Brand } from "@/components/brand";
import type { Preferences, Workspace } from "./types";

function PreferencesForm({
  workspace,
  preferences = {},
  onboarding = false,
  onSave,
}: {
  workspace: Workspace;
  preferences?: Preferences;
  onboarding?: boolean;
  onSave?: () => void;
}) {
  const task = useTask(),
    p = preferences,
    router = useRouter();
  const list = (f: FormData, key: string) =>
    String(f.get(key) || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  return (
    <form
      className="wk-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void task.run(async () => {
          await action(onboarding ? "onboarding" : "settings", {
            name: f.get("name"),
            website: String(f.get("website") || "") || undefined,
            services: list(f, "services"),
            industries: list(f, "industries"),
            countries: list(f, "countries"),
            cities: list(f, "cities"),
            customerType: f.get("customerType") || undefined,
            averageProjectValue: f.get("averageProjectValue")
              ? Number(f.get("averageProjectValue"))
              : undefined,
            notifyEngagement: f.has("notifyEngagement"),
            notifyEngagementEmail: f.has("notifyEngagementEmail"),
          });
          if (onboarding) {
            const selection = localStorage
              .getItem("pitchaudit-onboard-plan")
              ?.split(":");
            localStorage.removeItem("pitchaudit-onboard-plan");
            const path =
              selection && ["professional", "agency"].includes(selection[0])
                ? "/dashboard/billing?plan=" +
                  selection[0] +
                  "&cycle=" +
                  (selection[1] === "month" ? "month" : "year")
                : "/dashboard";
            router.replace(path);
            router.refresh();
          } else onSave?.();
          return "Workspace preferences saved.";
        });
      }}
    >
      <div className="wk-two">
        <Field label="Agency name">
          <input
            required
            maxLength={120}
            name="name"
            defaultValue={workspace.name === "My agency" ? "" : workspace.name}
            placeholder="Your agency"
          />
        </Field>
        <Field label="Agency website">
          <input
            type="url"
            name="website"
            defaultValue={p.website}
            placeholder="https://agency.com"
          />
        </Field>
      </div>
      <Field
        label="Services offered"
        hint="Separate multiple services with commas."
      >
        <input
          required
          name="services"
          defaultValue={p.services?.join(", ")}
          placeholder="Web design, local SEO"
        />
      </Field>
      <Field label="Target industries">
        <input
          name="industries"
          defaultValue={p.industries?.join(", ")}
          placeholder="Roofing, HVAC, landscaping"
        />
      </Field>
      <div className="wk-two">
        <Field label="Target countries">
          <input
            name="countries"
            defaultValue={p.countries?.join(", ")}
            placeholder="United States"
          />
        </Field>
        <Field label="Target cities">
          <input
            name="cities"
            defaultValue={p.cities?.join(", ")}
            placeholder="Austin, Dallas"
          />
        </Field>
        <Field label="Average project value">
          <input
            type="number"
            min="0"
            step=".01"
            name="averageProjectValue"
            defaultValue={p.averageProjectValue}
            placeholder="5000"
          />
        </Field>
        <Field label="Preferred customer">
          <input
            name="customerType"
            defaultValue={p.customerType}
            placeholder="Local home-service businesses"
          />
        </Field>
      </div>
      <label className="wk-check">
        <input
          type="checkbox"
          name="notifyEngagement"
          defaultChecked={p.notifyEngagement}
        />
        Show contact and meeting link clicks in my workspace notifications
      </label>
      <label className="wk-check">
        <input
          type="checkbox"
          name="notifyEngagementEmail"
          defaultChecked={p.notifyEngagementEmail}
        />
        Email {workspace.email} when a proposal visitor clicks a contact or
        meeting link
      </label>
      {task.feedback}
      <div>
        <Submit busy={task.busy}>
          {onboarding ? "Open my workspace" : "Save preferences"}
          <ArrowRight size={15} />
        </Submit>
      </div>
    </form>
  );
}
export function Onboarding({ workspace }: { workspace: Workspace }) {
  return (
    <main className="wk-auth">
      <header>
        <Link href="/">
          <Brand />
        </Link>
      </header>
      <section className="wk-auth-card wide">
        <h1>Set up your agency</h1>
        <p>
          Tell us about your services so we can tailor opportunities to your
          business.
        </p>
        <PreferencesForm workspace={workspace} onboarding />
      </section>
    </main>
  );
}
export function Settings() {
  const { data, reload } = useWorkspace(),
    task = useTask(),
    router = useRouter();
  return (
    <>
      <Heading
        title="Workspace settings"
        description="Manage your agency profile, target market, and account."
      />
      <Panel title="Agency preferences">
        <PreferencesForm
          workspace={data.workspace}
          preferences={data.preferences}
          onSave={reload}
        />
      </Panel>
      <Panel title="Account">
        <p>
          Signed in as <strong>{data.workspace.email}</strong>
        </p>
        <Link className="wk-secondary" href="/forgot-password">
          Request a password reset
        </Link>
      </Panel>
      <Panel title="Delete account">
        <p>
          Deleting your account permanently removes this workspace and its
          prospects, audits, and proposals.
        </p>
        <form
          className="wk-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void task.run(async () => {
              await action("account-delete", {
                confirmation: f.get("confirmation"),
              });
              await authClient().auth.signOut();
              router.replace("/");
              router.refresh();
            });
          }}
        >
          <Field label="Type DELETE to confirm">
            <input
              name="confirmation"
              pattern="DELETE"
              required
              autoComplete="off"
            />
          </Field>
          {task.feedback}
          <div>
            <button className="wk-danger" disabled={task.busy}>
              Delete account permanently
            </button>
          </div>
        </form>
      </Panel>
    </>
  );
}
export function BrandingPage() {
  const { data, reload } = useWorkspace(),
    b = data.branding || {},
    task = useTask();
  return (
    <>
      <Heading
        title="Agency branding"
        description="Set the identity and contact details used on your client proposals."
      />
      <Panel title="Brand identity">
        <form
          className="wk-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void task.run(async () => {
              const file = f.get("logo");
              f.delete("logo");
              if (file instanceof File && file.size) {
                if (file.size > 1048576)
                  throw new Error("Choose a logo smaller than 1 MB.");
                const logo = new FormData();
                logo.set("logo", file);
                const res = await fetch("/api/workspace/logo", {
                  method: "POST",
                  body: logo,
                });
                if (!res.ok) {
                  const json = await res.json();
                  throw new Error(json.error || "Logo upload failed.");
                }
              }
              await action("branding", Object.fromEntries(f));
              reload();
              return "Agency branding saved.";
            });
          }}
        >
          <Field label="Business name">
            <input
              name="name"
              required
              defaultValue={b.name || data.workspace.name}
            />
          </Field>
          <div className="wk-two">
            <Field label="Agency logo" hint="PNG, JPEG, or WebP up to 1 MB.">
              <input
                type="file"
                name="logo"
                accept="image/png,image/jpeg,image/webp"
              />
            </Field>
            <Field label="Brand color">
              <input
                name="color"
                type="color"
                defaultValue={b.color || "#059669"}
              />
            </Field>
            <Field label="Contact email">
              <input
                type="email"
                name="contact_email"
                defaultValue={b.contact_email || data.workspace.email}
              />
            </Field>
            <Field label="Website">
              <input
                type="url"
                name="website"
                placeholder="https://"
                defaultValue={b.website}
              />
            </Field>
            <Field label="Meeting booking link">
              <input
                type="url"
                name="booking_url"
                defaultValue={b.booking_url}
                placeholder="https://"
              />
            </Field>
            <Field label="Proposal currency">
              <select name="currency" defaultValue={b.currency || "USD"}>
                {["USD", "EUR", "GBP", "CAD", "AUD", "INR", "PKR"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          {task.feedback}
          <div>
            <Submit busy={task.busy}>
              <Palette size={15} />
              Save branding
            </Submit>
          </div>
        </form>
      </Panel>
    </>
  );
}
export function Billing({
  cycle = "year",
  selectedPlan = "",
}: {
  cycle?: string;
  selectedPlan?: string;
}) {
  const { data } = useWorkspace(),
    [annual, setAnnual] = useState(cycle !== "month"),
    task = useTask(),
    plan = data.workspace.plan;
  const checkout = (p: string) =>
    task.run(async () => {
      const r = await action<{ url: string }>("checkout", {
        plan: p,
        interval: annual ? "year" : "month",
      });
      location.assign(r.url);
    });
  return (
    <>
      <Heading
        title="Billing and credits"
        description="Manage your subscription and sales package usage."
      >
        <Badge>{label(plan)} plan</Badge>
      </Heading>
      <div className="wk-metrics three">
        <Metric
          label="Package credits remaining"
          value={data.credits.allowance}
        />
        <Metric label="Additional credits" value={data.credits.extra} />
        <Metric label="Current plan" value={label(plan)} />
      </div>
      {task.feedback}
      <Panel title="Subscription">
        <p>
          A sales package includes a website audit, its redesign concept, and a
          client proposal.
        </p>
        <div className="wk-tabs">
          <button aria-pressed={!annual} onClick={() => setAnnual(false)}>
            Monthly
          </button>
          <button aria-pressed={annual} onClick={() => setAnnual(true)}>
            Annual
          </button>
        </div>
        <div className="wk-two">
          {[
            {
              id: "professional",
              monthly: 49,
              yearly: 399,
              credits: 20,
              features: [
                "Full website analysis",
                "White-label proposals",
                "PDF export",
              ],
            },
            {
              id: "agency",
              monthly: 99,
              yearly: 799,
              credits: 60,
              features: [
                "Bulk analysis",
                "Opportunity monitoring",
                "Engagement analytics",
              ],
            },
          ].map((p) => (
            <div
              className={
                "wk-tier" + (selectedPlan === p.id ? " wk-selected-tier" : "")
              }
              key={p.id}
            >
              <h3>{label(p.id)}</h3>
              <strong>
                ${annual ? p.yearly : p.monthly}
                <small> / {annual ? "year" : "month"}</small>
              </strong>
              <p>{p.credits} sales packages each month</p>
              <ul>
                {p.features.map((f) => (
                  <li key={f}>
                    <Check size={14} />
                    {f}
                  </li>
                ))}
              </ul>
              <button
                className="wk-primary"
                disabled={task.busy || p.id === plan}
                onClick={() => checkout(p.id)}
              >
                {p.id === plan ? "Current plan" : "Choose " + label(p.id)}
              </button>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Additional credits">
        <p>
          Get 5 additional sales package credits for a one-time payment of $49.
        </p>
        <button
          className="wk-secondary"
          disabled={task.busy}
          onClick={() => checkout("credits")}
        >
          <Plus size={15} />
          Buy 5 credits
        </button>
      </Panel>
      {plan !== "free" && (
        <Panel title="Billing portal">
          <p>Manage your payment method, invoices, and subscription.</p>
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                const r = await action<{ url: string }>("portal", {});
                location.assign(r.url);
              })
            }
          >
            <CreditCard size={15} />
            Open billing portal
          </button>
        </Panel>
      )}
    </>
  );
}
export function Monitoring() {
  const { data, reload } = useWorkspace(),
    task = useTask();
  return (
    <>
      <Heading
        title="Opportunity monitoring"
        description="Schedule recurring audits to see observable changes to your prospects’ websites."
      />
      <Panel title="Monitor a website">
        {data.workspace.plan !== "agency" ? (
          <>
            <p>Monitoring is included in the Agency plan.</p>
            <Link className="wk-secondary" href="/dashboard/billing">
              View plans
            </Link>
          </>
        ) : data.prospects.length ? (
          <form
            className="wk-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void task.run(async () => {
                await action("monitoring", {
                  prospectId: f.get("prospectId"),
                  intervalDays: Number(f.get("intervalDays")),
                  active: true,
                });
                reload();
                return "Monitoring schedule saved.";
              });
            }}
          >
            <div className="wk-two">
              <Field label="Prospect">
                <select name="prospectId">
                  {data.prospects.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Check every">
                <select name="intervalDays">
                  {[1, 7, 14, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "day" : "days"}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div>
              <Submit busy={task.busy}>Save schedule</Submit>
            </div>
          </form>
        ) : (
          <Empty
            title="Add a prospect first"
            href="/dashboard/discover"
            cta="Add prospect"
          >
            Select a business to monitor for changes.
          </Empty>
        )}
        {task.feedback}
      </Panel>
      <Panel title="Monitoring schedules">
        {data.monitoring.length ? (
          <Table head={["Prospect", "Frequency", "Next check", "Status", ""]}>
            {data.monitoring.map((m) => (
              <tr key={m.id}>
                <td>
                  {data.prospects.find((p) => p.id === m.prospect_id)?.name ||
                    "Prospect"}
                </td>
                <td>{m.interval_days} days</td>
                <td>{dateLabel(m.next_check_at)}</td>
                <td>
                  <Badge>{m.active ? "Active" : "Paused"}</Badge>
                </td>
                <td>
                  <button
                    className="wk-text-link"
                    disabled={task.busy}
                    onClick={() =>
                      task.run(async () => {
                        await action("monitoring", {
                          prospectId: m.prospect_id,
                          intervalDays: m.interval_days,
                          active: !m.active,
                        });
                        reload();
                        return "Schedule updated.";
                      })
                    }
                  >
                    {m.active ? "Pause" : "Resume"}
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="wk-note">No scheduled checks yet.</p>
        )}
      </Panel>
      <Panel title="Recent notifications">
        <ActivityFeed rows={data.notifications} />
      </Panel>
    </>
  );
}
export function Analytics() {
  const { data } = useWorkspace();
  if (data.workspace.plan !== "agency")
    return (
      <>
        <Heading title="Engagement analytics" />
        <Panel>
          <Empty
            title="Proposal engagement analytics"
            href="/dashboard/billing"
            cta="View Agency plan"
          >
            See proposal views, section interactions, and booking clicks on the
            Agency plan.
          </Empty>
        </Panel>
      </>
    );
  const events = data.events,
    counts = ["opened", "viewed", "section", "meeting", "contact"].map(
      (event) => ({
        name: label(event),
        count: events.filter((e) => e.event === event).length,
      }),
    );
  return (
    <>
      <Heading
        title="Engagement analytics"
        description="First-party interactions on published proposals from visitors who allow analytics."
      />
      <div className="wk-metrics three">
        <Metric label="Proposal views" value={data.metrics.views ?? 0} />
        <Metric label="Meeting CTA clicks" value={data.metrics.meetings ?? 0} />
        <Metric label="Recent events" value={events.length} />
      </div>
      <Panel title="Recent engagement by action">
        {events.length ? (
          <div className="wk-chart">
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={counts}>
                <CartesianGrid vertical={false} stroke="#dce4e0" />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Bar
                  dataKey="count"
                  name="Events"
                  fill="#168363"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty title="No engagement recorded">
            Share a published proposal to start collecting consented events.
          </Empty>
        )}
      </Panel>
      <Panel title="Engagement history">
        {events.length ? (
          <Table head={["Proposal", "Event", "Section", "Date"]}>
            {events.map((e) => (
              <tr key={e.id}>
                <td>
                  {data.proposals.find((p) => p.id === e.proposal_id)?.title ||
                    "Proposal"}
                </td>
                <td>{label(e.event)}</td>
                <td>{e.section || "—"}</td>
                <td>{dateLabel(e.created_at)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="wk-note">No recorded events yet.</p>
        )}
      </Panel>
    </>
  );
}

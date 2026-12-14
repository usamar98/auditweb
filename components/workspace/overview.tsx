"use client";
import Link from "next/link";
import { Atlas } from "./atlas";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FileText,
  Plus,
  Radar,
  ScanLine,
  FolderKanban,
  Users,
  Target,
} from "lucide-react";
import { useWorkspace } from "./shell";
import { Heading, Panel, Metric, Empty, Table, Badge, useResource } from "./ui";
import { dateLabel, label } from "./client";
import type { Activity } from "./types";

export function ActivityFeed({ rows }: { rows: Activity[] }) {
  return rows.length ? (
    <ul className="wk-feed">
      {rows.slice(0, 12).map((x) => (
        <li key={x.id}>
          <span className="wk-feed-dot" />
          <div>
            <strong>{label(x.title || x.message || x.action)}</strong>
            <small>{dateLabel(x.created_at)}</small>
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <Empty title="No activity yet">
      Your team’s recent work will appear here.
    </Empty>
  );
}
export function Overview() {
  const { data } = useWorkspace(),
    m = data.metrics;
  const won = useResource<{
    totals:
      | {
          currency: string | null;
          deals: number;
          amount: number;
          priced: number;
        }[]
      | null;
  }>("/api/workspace/won-deals", 0, data);
  const totals = won.data?.totals ?? [];
  const opportunities = data.prospects.filter((p) => Number(p.score) >= 60);
  const qualified = opportunities
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, 5);
  const prospectCount = m.prospects ?? data.prospects.length;
  const proposalCount = m.proposals ?? data.proposals.length;
  const stats = [
    ["Discovered prospects", prospectCount, Users, "leads?view=pipeline"],
    [
      "Qualified opportunities",
      m.opportunities ?? opportunities.length,
      Target,
      "leads?view=pipeline&filter=high",
    ],
    [
      "Completed audits",
      m.audits ?? data.audits.filter((a) => a.status === "completed").length,
      ScanLine,
      "audits",
    ],
    ["Generated proposals", proposalCount, FileText, "proposals"],
  ] as const;
  const firstSteps = [
    ["Discover leads", "leads"],
    ["Create a pitch", "leads?view=pipeline"],
    ["Review and share", "proposals"],
  ] as const;
  return (
    <>
      <Heading
        title="Workspace overview"
        description="Your prospect pipeline and sales activity at a glance."
      >
        <Link className="wk-primary" href="/dashboard/audits/new">
          <Plus size={16} />
          New audit
        </Link>
      </Heading>
      {proposalCount === 0 && (
        <Atlas className="wk-get-started">
          <h2>
            {prospectCount
              ? "Build your first pitch"
              : "Start with your first lead"}
          </h2>
          <p>
            {prospectCount
              ? "Choose a business from your pipeline and turn your findings into a proposal."
              : "Pick a niche and a city to find potential clients, then create a pitch for the best match."}
          </p>
          <div className="wk-steps">
            {firstSteps.map(([name, path], index) => (
              <Link
                key={path}
                href={"/dashboard/" + path}
                aria-current={
                  index === (prospectCount ? 1 : 0) ? "step" : undefined
                }
              >
                <span>
                  {index === 0 && prospectCount > 0 ? (
                    <Check size={13} aria-label="Complete" />
                  ) : (
                    index + 1
                  )}
                </span>
                {name}
                <ArrowRight size={15} />
              </Link>
            ))}
          </div>
        </Atlas>
      )}
      <div className="wk-metrics wk-stats">
        {stats.map(([name, count, Icon, path]) => (
          <Link key={path} href={"/dashboard/" + path} className="wk-metric">
            <Icon aria-hidden="true" />
            <span>{name}</span>
            <strong>{count}</strong>
            <ArrowUpRight aria-hidden="true" />
          </Link>
        ))}
      </div>
      {proposalCount > 0 && (
        <div className="wk-actions">
          {[
            [
              "Find opportunities",
              "Choose a niche and city to find businesses worth pitching.",
              "discover",
              Radar,
            ],
            [
              "Pitch Studio",
              "Review your proposals and prepare outreach.",
              "proposals",
              ScanLine,
            ],
            [
              "Review your pipeline",
              "Move your sales conversations forward.",
              "prospects",
              FolderKanban,
            ],
          ].map(([name, desc, path, Icon]) => {
            const I = Icon as typeof Radar;
            return (
              <Link href={"/dashboard/" + String(path)} key={String(path)}>
                <I size={21} />
                <div>
                  <strong>{String(name)}</strong>
                  <small>{String(desc)}</small>
                </div>
                <ArrowRight size={15} />
              </Link>
            );
          })}
        </div>
      )}
      {!!totals.length && (
        <Panel
          title="Won deals"
          accessory={
            <Link
              className="wk-text-link"
              href="/dashboard/leads?view=pipeline&filter=won"
            >
              View won leads <ArrowRight size={13} />
            </Link>
          }
        >
          <div className="wk-metrics three">
            <Metric
              label="Won leads"
              value={totals.reduce((sum, t) => sum + t.deals, 0)}
            />
            {totals
              .filter((t) => t.priced > 0)
              .map((t) => (
                <Metric
                  key={t.currency}
                  label={"Estimated value · " + t.currency}
                  value={Number(t.amount).toLocaleString("en", {
                    maximumFractionDigits: 2,
                  })}
                />
              ))}
          </div>
          <p className="wk-note">
            Based on accepted terms or the latest published quote for each won
            lead. Unpriced deals are excluded from estimates. These estimates
            don’t confirm payment.
          </p>
        </Panel>
      )}
      {!!data.dueFollowUps?.length && (
        <Panel title="Follow-ups due">
          {data.dueFollowUps.map((p) => (
            <div key={p.id} className="wk-pitch-progress">
              <Link
                className="wk-text-link"
                href={"/dashboard/leads?view=pipeline&prospect=" + p.id}
              >
                {p.name}
              </Link>
              <small>
                {p.status} · {dateLabel(p.follow_up_at)}
              </small>
            </div>
          ))}
        </Panel>
      )}
      <div className="wk-columns">
        <Panel
          title="Recommended opportunities"
          accessory={
            <Link
              className="wk-text-link"
              href="/dashboard/leads?view=pipeline&filter=high"
            >
              View all <ArrowRight size={13} />
            </Link>
          }
        >
          {qualified.length ? (
            <Table head={["Business", "Score", "Stage"]}>
              {qualified.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link
                      href={"/dashboard/leads?view=pipeline&prospect=" + p.id}
                    >
                      {p.name}
                    </Link>
                  </td>
                  <td>{p.score}</td>
                  <td>
                    <Badge>{label(p.status)}</Badge>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title="Find your first opportunity"
              href="/dashboard/audits/new"
              cta="Analyze a website"
            >
              Run an audit to identify prospects that fit your services.
            </Empty>
          )}
        </Panel>
        <Panel title="Recent activity">
          <ActivityFeed rows={data.activity} />
        </Panel>
      </div>
      <div className="wk-metrics three">
        <Metric
          label="Proposal views"
          value={
            m.views ?? data.events.filter((e) => e.event === "viewed").length
          }
        />
        <Metric
          label="Meeting CTA clicks"
          value={
            m.meetings ??
            data.events.filter((e) => e.event === "meeting").length
          }
        />
        <Metric
          label="Available package credits"
          value={data.credits.allowance + data.credits.extra}
        />
      </div>
      {data.notifications.length > 0 && (
        <Panel title="Notifications">
          <ActivityFeed rows={data.notifications} />
        </Panel>
      )}
    </>
  );
}

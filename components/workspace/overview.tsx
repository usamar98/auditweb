"use client";
import Link from "next/link";
import { ArrowRight, Plus, Radar, ScanLine, FolderKanban } from "lucide-react";
import { useWorkspace } from "./shell";
import { Heading, Panel, Metric, Empty, Table, Badge } from "./ui";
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
  const qualified = data.prospects
    .filter((p) => Number(p.score) >= 60)
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, 5);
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
      {m.proposals === 0 && (
        <Panel title="Your first pitch">
          <div className="growth-steps">
            {[
              [
                "Discover leads",
                "/dashboard/discover",
                data.prospects.length > 0,
              ],
              [
                "Create a pitch",
                "/dashboard/prospects",
                data.proposals.length > 0,
              ],
              ["Review and share", "/dashboard/proposals", false],
            ].map(([name, href, done]) => (
              <Link key={String(href)} href={String(href)}>
                {done ? "✓ " : ""}
                {name}
                <ArrowRight size={14} />
              </Link>
            ))}
          </div>
        </Panel>
      )}
      <div className="wk-metrics">
        <Metric
          label="Discovered prospects"
          value={m.prospects ?? data.prospects.length}
        />
        <Metric
          label="Qualified opportunities"
          value={m.opportunities ?? qualified.length}
        />
        <Metric
          label="Completed audits"
          value={
            m.audits ??
            data.audits.filter((a) => a.status === "completed").length
          }
        />
        <Metric
          label="Generated proposals"
          value={m.proposals ?? data.proposals.length}
        />
      </div>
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
      {!!data.dueFollowUps?.length && (
        <Panel title="Follow-ups due">
          {data.dueFollowUps.map((p) => (
            <div key={p.id} className="wk-pitch-progress">
              <Link
                className="wk-text-link"
                href={"/dashboard/prospects/" + p.id}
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
            <Link className="wk-text-link" href="/dashboard/opportunities">
              View all <ArrowRight size={13} />
            </Link>
          }
        >
          {qualified.length ? (
            <Table head={["Business", "Score", "Stage"]}>
              {qualified.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={"/dashboard/prospects/" + p.id}>{p.name}</Link>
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

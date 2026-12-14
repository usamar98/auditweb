"use client";
import { LeadLink as Link } from "./lead-navigation";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useLeadRouter } from "./lead-navigation";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
} from "lucide-react";
import { Brand } from "@/components/brand";
import {
  action,
  api,
  dateLabel,
  downloadFile,
  label,
  safeHttp,
} from "./client";
import { useWorkspace } from "./shell";
import {
  Field,
  Panel,
  Heading,
  useResource,
  useTask,
  Loading,
  Badge,
  Submit,
} from "./ui";
import { PitchActions } from "./pitch-actions";
import type { LeadContact } from "@/lib/discovery/types";
import { ConceptPreview } from "./studio";
import { ProposalDelivery, RestoreProposalLink } from "./proposal-delivery";
import { OfferResponse, TermsEditor } from "@/components/sales/proposal-terms";
import { ProposalVideoPlayer } from "@/components/workspace/pitch-video-player";
import type { OfferView, SalesTerms } from "@/lib/sales/types";
import { Findings } from "./audits";
import type { ProposalDetail, Section } from "./types";
type Scenario = {
  spend: number;
  cpc: number;
  current: number;
  proposed: number;
  close: number;
  value: number;
};
const roiFields = [
  ["spend", "Monthly ad spend"],
  ["cpc", "Cost per click"],
  ["current", "Current conversion rate (%)"],
  ["proposed", "Proposed conversion rate (%)"],
  ["close", "Lead closing rate (%)"],
  ["value", "Average customer value"],
] as const;
const defaults: Scenario = {
  spend: 1000,
  cpc: 5,
  current: 2,
  proposed: 3,
  close: 20,
  value: 500,
};
function money(n: number, c = "USD") {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: c,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return n.toLocaleString() + " " + c;
  }
}
function ScenarioView({ s, currency }: { s: Scenario; currency?: string }) {
  const clicks = s.spend / s.cpc;
  if (!isFinite(clicks) || !s.cpc) return null;
  const before = (clicks * s.current) / 100,
    after = (clicks * s.proposed) / 100,
    customers = ((after - before) * s.close) / 100;
  return (
    <div className="wk-roi">
      <h3>Hypothetical monthly scenario</h3>
      <p>Based on the supplied assumptions. Actual results will vary.</p>
      <dl>
        {[
          ["Monthly clicks", clicks.toFixed(1)],
          ["Current leads", before.toFixed(1)],
          ["Proposed leads", after.toFixed(1)],
          ["Additional leads", (after - before).toFixed(1)],
          ["Additional customers", customers.toFixed(2)],
          ["Additional gross revenue", money(customers * s.value, currency)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <small>{roiFields.map(([k, t]) => t + " " + s[k]).join(" · ")}</small>
    </div>
  );
}
type Detail = ProposalDetail & {
  proposal: ProposalDetail["proposal"] & {
    roi?: Scenario | null;
    sales_terms?: SalesTerms | null;
  };
  offer?: OfferView | null;
};
type EditorDetail = Detail & {
  shareUrl?: string | null;
  hasPitchVideo?: boolean;
  outreach?: { id: string; body: string } | null;
  contacts?: LeadContact[];
  followUpAt?: string | null;
  stage?: string;
};
export function ProposalEditor({ id }: { id: string }) {
  const view = useResource<EditorDetail>("/api/workspace/proposals/" + id);
  return view.data ? (
    <Edit key={id} detail={view.data} refresh={view.reload} />
  ) : (
    <Loading error={view.error} retry={view.reload} />
  );
}
function Edit({
  detail,
  refresh,
}: {
  detail: EditorDetail;
  refresh: () => void;
}) {
  const p = detail.proposal,
    [sections, setSections] = useState<Section[]>(
      detail.sections.filter((s) => s.key !== "roi"),
    ),
    [scenario, setScenario] = useState<Scenario>(p.roi || defaults),
    [withRoi, setWithRoi] = useState(!!p.roi),
    [localShare, setLocalShare] = useState<{
      detail: EditorDetail;
      url: string;
      recoverable?: boolean;
    } | null>(null);
  const delivery = useTask();
  const currentChange = localShare?.detail === detail ? localShare : null;
  const published = currentChange
    ? !!currentChange.url
    : p.status === "published";
  const share = currentChange
    ? currentChange.url
    : published
      ? detail.shareUrl ||
        (localShare?.recoverable === false ? localShare.url : "")
      : "";
  const task = useTask(),
    { reload, data } = useWorkspace(),
    router = useLeadRouter();
  const update = (i: number, fields: Partial<Section>) =>
    setSections((s) => s.map((v, n) => (n === i ? { ...v, ...fields } : v)));
  function move(i: number, offset: number) {
    setSections((s) => {
      const ordered = [...s];
      [ordered[i], ordered[i + offset]] = [ordered[i + offset], ordered[i]];
      return ordered;
    });
  }
  return (
    <>
      <Heading title="Proposal editor" description={p.title}>
        <Badge>{label(p.status)}</Badge>
      </Heading>
      <PitchActions
        proposal={p}
        outreach={detail.outreach}
        stage={detail.stage}
        followUpAt={detail.followUpAt}
      >
        <Panel>
          <form
            className="wk-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget),
                publish =
                  (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ) === "publish";
              void task.run(async () => {
                await action("proposal-update", {
                  id: p.id,
                  title: f.get("title"),
                  sections: [
                    ...sections.filter((s) => s.key !== "roi"),
                    ...(withRoi
                      ? [
                          {
                            key: "roi",
                            title: "ROI scenario",
                            body: "Illustrative estimates based on the assumptions below.",
                            enabled: true,
                          },
                        ]
                      : []),
                  ].map((s, i) => ({ ...s, position: i })),
                  price: f.get("price") === "" ? null : Number(f.get("price")),
                  timeline: String(f.get("timeline")),
                  roi: withRoi ? scenario : null,
                });
                if (publish) {
                  const r = await action<{
                    url: string;
                    recoverable?: boolean;
                  }>("publish", {
                    id: p.id,
                  });
                  setLocalShare({
                    detail,
                    url: r.url,
                    recoverable: r.recoverable ?? false,
                  });
                }
                refresh();
                reload();
                return publish
                  ? "Proposal published. Choose a delivery channel below."
                  : "Proposal changes saved.";
              });
            }}
          >
            <Field label="Proposal title">
              <input required name="title" defaultValue={p.title} />
            </Field>
            <div className="wk-two">
              <Field label={"Project price (" + (p.currency || "USD") + ")"}>
                <input
                  name="price"
                  type="number"
                  step=".01"
                  min="0"
                  defaultValue={p.price ?? ""}
                />
              </Field>
              <Field label="Delivery timeline">
                <input
                  name="timeline"
                  defaultValue={p.timeline || ""}
                  placeholder="For example, 4–6 weeks"
                />
              </Field>
            </div>
            <h2>Proposal sections</h2>
            <div className="wk-inline">
              {detail.hasPitchVideo &&
                !sections.some((s) => s.key === "video") && (
                  <button
                    className="wk-secondary"
                    type="button"
                    onClick={() =>
                      setSections((old) => [
                        ...old,
                        {
                          key: "video",
                          title: "Video walkthrough",
                          body: "A short presentation of the website review and proposed design.",
                          enabled: true,
                        },
                      ])
                    }
                  >
                    Include video pitch
                  </button>
                )}
            </div>
            {sections.map((s, i) => (
              <div className="wk-section-edit" key={s.id || s.key || i}>
                <div className="wk-inline">
                  <label className="wk-check">
                    <input
                      type="checkbox"
                      checked={s.enabled}
                      onChange={(e) => update(i, { enabled: e.target.checked })}
                    />
                    Include section
                  </label>
                  <span className="wk-spacer" />
                  <button
                    type="button"
                    className="wk-icon"
                    aria-label={"Move " + s.title + " up"}
                    disabled={!i}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="wk-icon"
                    aria-label={"Move " + s.title + " down"}
                    disabled={i === sections.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                </div>
                <Field label="Section title">
                  <input
                    required
                    value={s.title}
                    onChange={(e) => update(i, { title: e.target.value })}
                  />
                </Field>
                <Field label="Section content">
                  <textarea
                    rows={3}
                    value={s.body}
                    onChange={(e) => update(i, { body: e.target.value })}
                  />
                </Field>
              </div>
            ))}
            <label className="wk-check">
              <input
                type="checkbox"
                checked={withRoi}
                onChange={(e) => setWithRoi(e.target.checked)}
              />
              Include a hypothetical ROI scenario
            </label>
            {withRoi && (
              <>
                <div className="wk-two">
                  {roiFields.map(([k, t]) => (
                    <Field key={k} label={t}>
                      <input
                        type="number"
                        min={k === "cpc" ? 0.01 : 0}
                        max={
                          ["current", "proposed", "close"].includes(k)
                            ? 100
                            : undefined
                        }
                        step="any"
                        required
                        value={scenario[k]}
                        onChange={(e) =>
                          setScenario((s) => ({
                            ...s,
                            [k]: Number(e.target.value),
                          }))
                        }
                      />
                    </Field>
                  ))}
                </div>
                <ScenarioView s={scenario} currency={p.currency} />
              </>
            )}
            {task.feedback}
            <div className="wk-inline">
              <Submit busy={task.busy}>Save changes</Submit>
              <button
                className="wk-secondary"
                type="submit"
                value="publish"
                disabled={task.busy}
              >
                {published ? "Generate new share link" : "Publish and get link"}
                <ExternalLink size={14} />
              </button>
            </div>
            {published && (
              <p className="wk-note">
                Generating a new link deactivates the previous one.
              </p>
            )}
          </form>
        </Panel>
        {data.workspace.plan !== "free" && (
          <TermsEditor
            id={p.id}
            prospectId={p.prospect_id}
            currency={p.currency || "USD"}
            initial={p.sales_terms}
            refresh={refresh}
          />
        )}
      </PitchActions>
      {share && p.prospect_id && (
        <section className="wk-panel ld-delivery">
          <div>
            <h3>{p.sent_at ? "Pitch sent" : "Follow-up reminder"}</h3>
            <p className="wk-note">
              {detail.followUpAt
                ? "Reminder set for " +
                  new Date(detail.followUpAt).toLocaleDateString() +
                  ". Edit it in Deal & follow-up."
                : p.sent_at
                  ? "No reminder scheduled."
                  : "Email and Telegram confirmations schedule a reminder in 3 days for open leads. If you sent it elsewhere, mark it sent here."}
            </p>
          </div>
          {!p.sent_at && (
            <button
              disabled={delivery.busy}
              className="wk-secondary"
              onClick={() =>
                delivery.run(async () => {
                  await action("mark-sent", { id: p.id });
                  refresh();
                  reload();
                  return "Delivery recorded.";
                })
              }
            >
              Mark sent
            </button>
          )}
          {delivery.feedback}
        </section>
      )}
      {share ? (
        <ProposalDelivery
          key={share}
          onSent={() => {
            refresh();
            reload();
          }}
          proposalId={p.id}
          shareUrl={share}
          contacts={detail.contacts}
          title={p.title}
        />
      ) : (
        <Panel title="Send proposal">
          {published ? (
            <RestoreProposalLink
              id={p.id}
              restored={(url) => {
                setLocalShare({ detail, url });
                refresh();
              }}
            />
          ) : (
            <p>
              Publish the proposal to share it by email, WhatsApp, SMS, or
              Telegram.
            </p>
          )}
        </Panel>
      )}
      <Panel title="Sharing and export">
        {share && (
          <div className="wk-inline">
            <a href={safeHttp(share)} target="_blank" rel="noreferrer">
              Open shared proposal
            </a>
            <button
              className="wk-secondary"
              onClick={() =>
                task.run(async () => {
                  await navigator.clipboard.writeText(
                    new URL(share, location.origin).href,
                  );
                  return "Share link copied.";
                })
              }
            >
              <Clipboard size={15} />
              Copy link
            </button>
          </div>
        )}
        <div className="wk-inline">
          {data.workspace.plan === "free" ? (
            <Link className="wk-secondary" href="/dashboard/billing">
              <Download size={15} />
              Upgrade for PDF export
            </Link>
          ) : (
            <button
              className="wk-secondary"
              disabled={task.busy}
              onClick={() =>
                task.run(() =>
                  downloadFile(
                    "/api/workspace/proposals/" + p.id + "/pdf",
                    "proposal.pdf",
                  ),
                )
              }
            >
              <Download size={15} />
              Export PDF
            </button>
          )}
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                const r = await action<{ id: string }>("duplicate", {
                  id: p.id,
                });
                reload();
                router.push("/dashboard/proposals/" + r.id);
              })
            }
          >
            <Copy size={15} />
            Duplicate
          </button>
          {published && (
            <button
              className="wk-danger"
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  await action("revoke", { id: p.id });
                  setLocalShare({ detail, url: "" });
                  reload();
                  refresh();
                  return "The share link has been revoked.";
                })
              }
            >
              Revoke link
            </button>
          )}
        </div>
      </Panel>
      {!!detail.events?.length && (
        <Panel title="Proposal engagement">
          <p>
            Earliest view in recent history ·{" "}
            {dateLabel(
              detail.events
                .filter((e) => e.event === "viewed")
                .map((e) => e.created_at)
                .sort()[0],
            )}
          </p>
          <p>
            Most recent recorded interaction ·{" "}
            {dateLabel(detail.events[0].created_at)}
          </p>
          <p>
            Recent meeting CTA clicks ·{" "}
            {detail.events.filter((e) => e.event === "meeting").length}
          </p>
          {[
            "redesign_opened",
            "pricing_viewed",
            "video_played",
            "accepted",
            "declined",
          ].map((event) => (
            <p key={event}>
              {label(event)} ·{" "}
              {detail.events?.filter((e) => e.event === event).length}
            </p>
          ))}
        </Panel>
      )}
    </>
  );
}
export function SharedProposal({ token }: { token: string }) {
  const view = useResource<Detail>("/api/p/" + encodeURIComponent(token)),
    [consent, setConsent] = useState<"ask" | "yes" | "no">("ask");
  const track = (event: string, section?: string) => {
    if (consent === "yes")
      void api("/api/p/" + encodeURIComponent(token), { event, section }).catch(
        () => undefined,
      );
  };
  const d = view.data;
  useEffect(() => {
    if (!d || consent !== "yes") return;
    const url = "/api/p/" + encodeURIComponent(token);
    void api(url, { event: "opened" }).catch(() => undefined);
    const t = window.setTimeout(
      () => void api(url, { event: "viewed" }).catch(() => undefined),
      3500,
    );
    return () => window.clearTimeout(t);
  }, [token, consent, d]);
  useEffect(() => {
    if (!d || consent !== "yes" || typeof IntersectionObserver === "undefined")
      return;
    const el = document.querySelector("[data-proposal-pricing]");
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        void api("/api/p/" + encodeURIComponent(token), {
          event: "pricing_viewed",
        }).catch(() => undefined);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [d, token, consent]);
  if (!d)
    return (
      <main className="wk-public">
        <Loading error={view.error} retry={view.reload} />
      </main>
    );
  const p = d.proposal,
    b = d.branding || {},
    color = /^#[0-9a-f]{6}$/i.test(b.color || "") ? b.color : "#16634e";
  return (
    <main
      className="wk-public"
      style={{ "--brand-accent": color } as React.CSSProperties}
    >
      <article className="wk-document">
        <header>
          <div>
            {safeHttp(b.logo_url) && (
              <Image
                unoptimized
                src={b.logo_url!}
                alt=""
                width={38}
                height={38}
              />
            )}
            <strong>{b.name || "Agency proposal"}</strong>
          </div>
          <span>
            {p.created_at ? dateLabel(p.updated_at || p.created_at) : ""}
          </span>
        </header>
        <div className="wk-document-title">
          <small>PROJECT PROPOSAL</small>
          <h1>{p.title}</h1>
          {p.timeline && <p>Estimated delivery · {p.timeline}</p>}
          {p.price != null && <b>{money(p.price, p.currency)}</b>}
        </div>
        {d.sections
          .filter((s) => s.enabled)
          .map((s) => (
            <section
              key={s.id || s.key || s.title}
              data-proposal-pricing={s.key === "pricing" ? "" : undefined}
            >
              <h2>{s.title}</h2>
              <p>{s.body}</p>
              {s.key === "screenshot" && d.screenshot && (
                <Image
                  unoptimized
                  width={1024}
                  height={720}
                  className="wk-capture"
                  src={d.screenshot}
                  alt="Captured prospect website"
                />
              )}
              {s.key === "findings" && !!d.findings?.length && (
                <Findings items={d.findings} />
              )}
              {s.key === "redesign" && d.redesign?.content && (
                <details
                  onToggle={(e) => {
                    if (e.currentTarget.open) track("redesign_opened");
                  }}
                >
                  <summary>Open redesign preview</summary>
                  <ConceptPreview content={d.redesign.content} />
                </details>
              )}
              {s.key === "roi" && p.roi && (
                <ScenarioView s={p.roi} currency={p.currency} />
              )}
              {s.key === "video" && (
                <ProposalVideoPlayer
                  token={token}
                  onPlay={() => track("video_played")}
                />
              )}
              {consent === "yes" && (
                <button
                  className="wk-text-link"
                  onClick={(e) => {
                    track("section", s.key || s.title);
                    e.currentTarget.disabled = true;
                    e.currentTarget.textContent = "Marked as reviewed";
                  }}
                >
                  Mark section reviewed
                </button>
              )}
            </section>
          ))}
        {d.offer && (
          <OfferResponse
            key={d.offer.revision}
            token={token}
            initial={d.offer}
          />
        )}
        <footer>
          {d.sections.some((s) => s.enabled && s.key === "contact") &&
            safeHttp(b.booking_url) && (
              <a
                className="wk-primary"
                href={safeHttp(b.booking_url)}
                onClick={() => track("meeting")}
                target="_blank"
                rel="noreferrer"
              >
                Book a meeting <ArrowRight size={15} />
              </a>
            )}
          {d.sections.some((s) => s.enabled && s.key === "contact") &&
            b.contact_email && (
              <a
                href={"mailto:" + encodeURIComponent(b.contact_email)}
                className="wk-secondary"
                onClick={() => track("contact")}
              >
                Contact the agency
              </a>
            )}
          {d.attribution && (
            <Link href="/" aria-label="Powered by SiteToPitch">
              <Brand />
            </Link>
          )}
        </footer>
      </article>
      {consent === "ask" && (
        <div className="wk-consent">
          <p>Allow anonymous proposal engagement analytics for the agency?</p>
          <button className="wk-secondary" onClick={() => setConsent("no")}>
            Decline
          </button>
          <button className="wk-primary" onClick={() => setConsent("yes")}>
            Allow analytics
          </button>
        </div>
      )}
    </main>
  );
}

"use client";
import { useState } from "react";
import { LeadLink as Link } from "./lead-navigation";
import Image from "next/image";
import { useLeadRouter } from "./lead-navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  LayoutTemplate,
  Plus,
  SquareSplitHorizontal,
} from "lucide-react";
import { useWorkspace } from "./shell";
import { action, dateLabel } from "./client";
import {
  Heading,
  Panel,
  Empty,
  Table,
  Field,
  Submit,
  useTask,
  useResource,
  Loading,
  Badge,
} from "./ui";
import type { Concept, Redesign } from "./types";
import { templates } from "@/lib/sales/types";
import { DesignTools } from "@/components/sales/design-tools";
import { PendingPitches } from "./quick-pitch";
import { TemplateLibrary } from "@/components/sales/template-library";
import "./studio.css";

export function StudioList({
  proposals = false,
  preparing,
}: {
  proposals?: boolean;
  preparing?: string;
}) {
  const { data, reload } = useWorkspace(),
    router = useLeadRouter(),
    task = useTask();
  const audits = data.audits.filter((a) => a.status === "completed");
  return (
    <>
      <Heading
        title={proposals ? "Pitch Studio" : "Redesign studio"}
        description={
          proposals
            ? "Build, edit, and share your client proposals."
            : "Turn an audited website into an editable homepage concept."
        }
      >
        {!proposals && (
          <Link className="wk-secondary" href="/design">
            <SquareSplitHorizontal size={15} /> Sample gallery
          </Link>
        )}
      </Heading>
      {proposals && <PendingPitches key={preparing} request={preparing} />}
      <div className={proposals ? undefined : "dws-start"}>
        {proposals && (
          <div className="wk-inline">
            <Link className="wk-primary" href="/dashboard/leads">
              Find a lead
            </Link>
            <Link className="wk-secondary" href="/dashboard/leads?view=pipeline">
              Create a pitch from your pipeline
            </Link>
          </div>
        )}
        {(!proposals || audits.length > 0) && (
          <Panel
            title={
              proposals
                ? "Create a proposal from an audit"
                : "Generate a redesign"
            }
          >
            {audits.length ? (
              <form
                className="wk-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void task.run(async () => {
                    const auditId = String(f.get("auditId"));
                    const result = await action<{ id: string }>(
                      proposals ? "proposal" : "redesign",
                      {
                        auditId,
                        ...(proposals
                          ? {
                              redesignId: data.redesigns.find(
                                (r) => r.audit_id === auditId,
                              )?.id,
                              template: f.get("template"),
                            }
                          : {}),
                      },
                    );
                    reload();
                    router.push(
                      "/dashboard/" +
                        (proposals ? "proposals/" : "redesigns/") +
                        result.id,
                    );
                  });
                }}
              >
                <Field label="Completed audit">
                  <select required name="auditId">
                    {audits.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.url} · {dateLabel(a.created_at)}
                      </option>
                    ))}
                  </select>
                </Field>
                {task.feedback}
                {proposals && (
                  <Field label="Service template">
                    <select name="template">
                      {templates.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </Field>
                )}
                <div>
                  <Submit busy={task.busy}>
                    <Plus size={15} />
                    {proposals ? "Create proposal" : "Generate concept"}
                  </Submit>
                </div>
              </form>
            ) : (
              <Empty
                title="Start with an audit"
                cta="Analyze a website"
                href="/dashboard/audits/new"
              >
                Complete a website audit to generate your first{" "}
                {proposals ? "proposal" : "redesign concept"}.
              </Empty>
            )}
          </Panel>
        )}
        {!proposals && (
          <Link href="/design" className="dws-feature">
            <Image
              src="/design/garden.webp"
              fill
              alt=""
              sizes="(max-width:800px) 90vw, 420px"
            />
            <span>
              <small>SAMPLE CONCEPT</small>
              <strong>Fieldform Gardens</strong>
              <b>
                Compare the redesign <ArrowUpRight size={15} />
              </b>
            </span>
          </Link>
        )}
      </div>
      <Panel title={proposals ? "Your proposals" : "Your concepts"}>
        {proposals && <TemplateLibrary />}
        {!proposals && data.redesigns.length > 0 ? (
          <div className="dws-saved">
            {data.redesigns.map((r) => (
              <Link key={r.id} href={"/dashboard/redesigns/" + r.id}>
                <div
                  className="dws-thumb"
                  style={
                    {
                      "--saved-accent": /^#[\da-f]{6}$/i.test(
                        r.content?.color ?? "",
                      )
                        ? r.content?.color
                        : "#265743",
                    } as React.CSSProperties
                  }
                >
                  <small>{r.content?.industry || "Website concept"}</small>
                  <strong>{r.content?.headline || r.title}</strong>
                  <i />
                </div>
                <div className="dws-saved-meta">
                  <div>
                    <b>{r.title || "Homepage concept"}</b>
                    <small>{dateLabel(r.created_at)}</small>
                  </div>
                  <ArrowUpRight size={16} />
                </div>
              </Link>
            ))}
          </div>
        ) : (proposals ? data.proposals.length : data.redesigns.length) > 0 ? (
          <Table head={["Name", "Status", "Created", ""]}>
            {(proposals ? data.proposals : data.redesigns).map((r) => (
              <tr key={r.id}>
                <td>
                  <Link
                    href={
                      "/dashboard/" +
                      (proposals ? "proposals/" : "redesigns/") +
                      r.id
                    }
                  >
                    {r.title}
                  </Link>
                </td>
                <td>
                  <Badge>{"status" in r ? r.status : "Proposed concept"}</Badge>
                </td>
                <td>{dateLabel(r.created_at)}</td>
                <td>
                  <Link
                    href={
                      "/dashboard/" +
                      (proposals ? "proposals/" : "redesigns/") +
                      r.id
                    }
                    aria-label={"Open " + r.title}
                  >
                    <ArrowRight size={16} />
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="wk-note">
            No saved {proposals ? "proposals" : "concepts"} yet.
          </p>
        )}
      </Panel>
    </>
  );
}
export function ConceptPreview({
  content,
  name,
}: {
  content: Concept;
  name?: string;
}) {
  const c = content,
    color = /^#[\da-f]{6}$/i.test(c.color || "") ? c.color! : "#08775e";
  const channels = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  const textColor =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] > 0.179
      ? "#101810"
      : "#ffffff";
  const image = /landscap|garden/i.test(c.industry ?? "")
    ? "/design/garden.webp"
    : /joinery|woodwork/i.test(c.industry ?? "")
      ? "/design/joinery.webp"
      : null;
  return (
    <div
      className={
        "wk-concept dws-concept " +
        (c.layout === "contact-first" ? "contact-first" : "service-first")
      }
      style={
        {
          "--concept-color": color,
          "--concept-on-color": textColor,
          fontFamily:
            c.font?.includes("serif") && !c.font?.includes("sans")
              ? "Georgia, serif"
              : undefined,
        } as React.CSSProperties
      }
    >
      <header>
        <div>
          <LayoutTemplate size={14} />
          <b>{name || c.industry || "Homepage concept"}</b>
        </div>
        <span>Proposed concept</span>
      </header>
      <div className="wk-concept-hero">
        {c.industry && <small className="dws-industry">{c.industry}</small>}
        <h2>{c.headline}</h2>
        <p>{c.description}</p>
        {c.cta && (
          <span className="wk-concept-cta">
            {c.cta}
            <ArrowRight size={13} />
          </span>
        )}
      </div>
      {image && (
        <figure className="dws-concept-photo">
          <Image
            src={image}
            alt=""
            fill
            sizes="(max-width:800px) 90vw, 520px"
          />
          <figcaption>Illustrative image</figcaption>
        </figure>
      )}
      {!!c.services?.length && (
        <div className="wk-concept-cards">
          {c.services.map((s, i) => (
            <div key={i}>
              <span />
              <strong>{typeof s === "string" ? s : s.title}</strong>
              {typeof s === "object" && <small>{s.description}</small>}
            </div>
          ))}
        </div>
      )}
      {!!c.benefits?.length && (
        <ul>
          {c.benefits.map((b) => (
            <li key={b}>
              <Check size={13} />
              {b}
            </li>
          ))}
        </ul>
      )}
      {c.contact && <footer>{c.contact}</footer>}
    </div>
  );
}
export function RedesignEditor({ id }: { id: string }) {
  const view = useResource<{ redesign: Redesign; screenshot?: string }>(
    "/api/workspace/redesigns/" + id,
  );
  return view.data ? (
    <RedesignForm
      key={view.data.redesign.id}
      redesign={view.data.redesign}
      screenshot={view.data.screenshot}
    />
  ) : (
    <Loading error={view.error} retry={view.reload} />
  );
}
function RedesignForm({
  redesign,
  screenshot,
}: {
  redesign: Redesign;
  screenshot?: string;
}) {
  const { reload, data } = useWorkspace(),
    [c, setC] = useState<Concept>(redesign.content || {}),
    task = useTask(),
    router = useLeadRouter();
  const audit = data.audits.find((a) => a.id === redesign.audit_id);
  const name = data.prospects.find((p) => p.id === audit?.prospect_id)?.name;
  const [preview, setPreview] = useState<"Compare" | "Current" | "Proposed">(
    screenshot ? "Compare" : "Proposed",
  );
  const [mobile, setMobile] = useState(false);
  const change = (key: keyof Concept, v: unknown) =>
    setC((x) => ({ ...x, [key]: v }));
  return (
    <>
      <Heading
        title={redesign.title || "Redesign concept"}
        description="Illustrative homepage concept. Edit the content before including it in a proposal."
      />
      <div className="dws-preview-controls">
        <span>
          <LayoutTemplate size={15} /> Design preview
        </span>
        <div role="group" aria-label="Current and proposed preview">
          {(["Compare", "Current", "Proposed"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={preview === item}
              onClick={() => setPreview(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Concept viewport">
          <button
            type="button"
            aria-pressed={!mobile}
            onClick={() => setMobile(false)}
          >
            Desktop
          </button>
          <button
            type="button"
            aria-pressed={mobile}
            onClick={() => setMobile(true)}
          >
            Mobile
          </button>
        </div>
      </div>
      <div
        className={
          preview === "Compare"
            ? "wk-two dws-previews"
            : "dws-previews dws-single"
        }
      >
        {preview !== "Proposed" && (
          <Panel title="Current website">
            {screenshot ? (
              <Image
                unoptimized
                width={1024}
                height={720}
                className="wk-capture"
                src={screenshot}
                alt="Current homepage capture"
              />
            ) : (
              <Empty title="No screenshot available">
                This audit has no browser capture.
              </Empty>
            )}
          </Panel>
        )}
        {preview !== "Current" && (
          <Panel title="Proposed concept">
            <div className={mobile ? "dws-phone-preview" : undefined}>
              <ConceptPreview content={c} name={name} />
            </div>
          </Panel>
        )}
      </div>
      <DesignTools
        id={redesign.id}
        auditId={redesign.audit_id}
        name={name || redesign.title || "Website concept"}
        content={c}
        onChoose={setC}
      />
      <Panel title="Customize concept">
        <form
          className="wk-form"
          onSubmit={(e) => {
            e.preventDefault();
            void task.run(async () => {
              await action("redesign", {
                auditId: redesign.audit_id,
                content: c,
              });
              reload();
              return "Concept saved.";
            });
          }}
        >
          <Field label="Hero headline">
            <input
              required
              value={c.headline || ""}
              onChange={(e) => change("headline", e.target.value)}
            />
          </Field>
          <Field label="Description">
            <textarea
              value={c.description || ""}
              onChange={(e) => change("description", e.target.value)}
            />
          </Field>
          <div className="wk-two">
            <Field label="Call to action">
              <input
                value={c.cta || ""}
                onChange={(e) => change("cta", e.target.value)}
              />
            </Field>
            <Field label="Accent color">
              <input
                type="color"
                value={c.color || "#08775e"}
                onChange={(e) => change("color", e.target.value)}
              />
            </Field>
            <Field label="Typography">
              <select
                value={c.font || "sans"}
                onChange={(e) => change("font", e.target.value)}
              >
                {[...new Set([c.font || "sans", "sans", "serif"])].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </Field>
            <Field label="Layout">
              <select
                value={c.layout || "service-first"}
                onChange={(e) => change("layout", e.target.value)}
              >
                {[
                  ...new Set([
                    c.layout || "service-first",
                    "contact-first",
                    "service-first",
                  ]),
                ].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Services" hint="One service per line">
            <textarea
              value={
                c.services
                  ?.map((s) => (typeof s === "string" ? s : s.title))
                  .join("\n") || ""
              }
              onChange={(e) => change("services", e.target.value.split("\n"))}
            />
          </Field>
          <Field label="Benefits" hint="One benefit per line">
            <textarea
              value={c.benefits?.join("\n") || ""}
              onChange={(e) => change("benefits", e.target.value.split("\n"))}
            />
          </Field>
          <Field label="Contact section">
            <input
              value={c.contact || ""}
              onChange={(e) => change("contact", e.target.value)}
            />
          </Field>
          {task.feedback}
          <div className="wk-inline">
            <Submit busy={task.busy}>Save concept</Submit>
            <button
              className="wk-secondary"
              type="button"
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  await action("redesign", {
                    auditId: redesign.audit_id,
                    content: c,
                  });
                  const q = await action<{ id: string }>("proposal", {
                    auditId: redesign.audit_id,
                    redesignId: redesign.id,
                  });
                  reload();
                  router.push("/dashboard/proposals/" + q.id);
                })
              }
            >
              Save and create proposal <ArrowRight size={14} />
            </button>
          </div>
        </form>
      </Panel>
    </>
  );
}

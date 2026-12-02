"use client";
import { useState } from "react";
import { Outreach } from "@/components/workspace/audits";
import { useWorkspace } from "@/components/workspace/shell";
import {
  Empty,
  Field,
  Heading,
  Panel,
  useResource,
  Loading,
} from "@/components/workspace/ui";
import { dateLabel } from "@/components/workspace/client";
type Draft = {
  id: string;
  format: string;
  tone: string;
  body: string;
  created_at: string;
};
function DraftHistory({ id }: { id: string }) {
  const r = useResource<Draft[]>("/api/sales/drafts?auditId=" + id);
  return (
    <Panel title="Saved drafts">
      {r.data ? (
        <>
          <button type="button" className="wk-text-link" onClick={r.reload}>
            Refresh drafts
          </button>
          {r.data.length ? (
            r.data.map((d) => (
              <details key={d.id}>
                <summary>
                  {d.format} · {dateLabel(d.created_at)}
                </summary>
                <p style={{ whiteSpace: "pre-wrap" }}>{d.body}</p>
              </details>
            ))
          ) : (
            <p>Generate a draft from the selected audit.</p>
          )}
        </>
      ) : (
        <Loading error={r.error} retry={r.reload} />
      )}
    </Panel>
  );
}
export function OutreachStudio({ initial }: { initial?: string }) {
  const { data } = useWorkspace(),
    audits = data.audits.filter((a) => a.status === "completed");
  const [selected, setSelected] = useState(initial || "");
  const id = audits.find((a) => a.id === selected)?.id || audits[0]?.id;
  return (
    <>
      <Heading
        title="Outreach studio"
        description="Prepare and review a personal draft using the prospect’s website evidence."
      />
      {id ? (
        <>
          <Panel>
            <Field label="Audited business">
              <select value={id} onChange={(e) => setSelected(e.target.value)}>
                {audits.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.url} · {dateLabel(a.created_at)}
                  </option>
                ))}
              </select>
            </Field>
          </Panel>
          <Outreach key={id} auditId={id} />
          <DraftHistory id={id} />
        </>
      ) : (
        <Empty
          title="Complete a website audit"
          cta="Start an audit"
          href="/dashboard/audits/new"
        >
          Your draft will use findings from that business’s website.
        </Empty>
      )}
    </>
  );
}

"use client";
import { useState } from "react";
import { templates, type SalesTemplate } from "@/lib/sales/types";
import { api } from "@/components/workspace/client";
import {
  Field,
  Loading,
  Submit,
  useResource,
  useTask,
} from "@/components/workspace/ui";
type Template = {
  template: SalesTemplate;
  scope: string;
  deliverables: string;
};
export function TemplateLibrary() {
  const [opened, setOpened] = useState(false);
  return (
    <details onToggle={(e) => setOpened(e.currentTarget.open)}>
      <summary>Edit reusable proposal templates</summary>
      {opened && <TemplateSettings />}
    </details>
  );
}
function TemplateSettings() {
  const r = useResource<Template[]>("/api/sales/templates"),
    [selected, setSelected] = useState<SalesTemplate>(templates[0]),
    task = useTask();
  if (!r.data) return <Loading error={r.error} retry={r.reload} />;
  const current = r.data.find((row) => row.template === selected);
  return (
    <form
      key={selected}
      className="wk-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void task.run(async () => {
          await api("/api/sales/templates", {
            template: selected,
            scope: f.get("scope"),
            deliverables: f.get("deliverables"),
          });
          r.reload();
          return "Template saved for new proposals.";
        });
      }}
    >
      <Field label="Template to edit">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value as SalesTemplate)}
        >
          {templates.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </Field>
      <Field
        label="Additional project scope"
        hint="This text follows the prospect's own audit recommendations."
      >
        <textarea maxLength={6000} name="scope" defaultValue={current?.scope} />
      </Field>
      <Field
        label="Standard deliverables"
        hint="Leave blank to use the built-in service deliverables."
      >
        <textarea
          maxLength={6000}
          name="deliverables"
          defaultValue={current?.deliverables}
        />
      </Field>
      <div>
        <Submit busy={task.busy}>Save template</Submit>
      </div>
      {task.feedback}
    </form>
  );
}

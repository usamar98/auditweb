"use client";
import { useLeadResearch } from "./lead-research";
import { useState } from "react";
import { Plus, Upload } from "lucide-react";
import { action } from "./client";
import { useWorkspace } from "./shell";
import { Field, Panel, Submit, useTask } from "./ui";
import { csvRows, type ImportRow } from "./csv";
export function ProspectImport() {
  const research = useLeadResearch();
  const { reload } = useWorkspace();
  const task = useTask();
  const [tab, setTab] = useState("Add business");
  const [file, setFile] = useState<File | null>(null);
  const tabs = ["Add business", "Paste URLs", "Import CSV"];
  return (
    <Panel title="Import prospects">
      {" "}
      <div className="wk-tabs">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <form
        key={tab}
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          void task.run(async () => {
            if (tab === "Add business") {
              const saved = await action<{ id: string }>(
                "prospect",
                Object.fromEntries(f),
              );
              const outcome = await research.check(saved.id);
              reload();
              form.reset();
              return "Business saved to your pipeline. " + outcome;
            }
            let rows: ImportRow[];
            if (tab === "Paste URLs")
              rows = String(f.get("urls"))
                .split(/[\s,]+/)
                .filter(Boolean)
                .map((url) => ({ url }));
            else {
              if (!file) throw new Error("Choose a CSV file.");
              if (file.size > 1024 * 1024)
                throw new Error("Choose a CSV smaller than 1 MB.");
              rows = csvRows(await file.text());
            }
            if (!rows.length || rows.length > 100)
              throw new Error("Import between 1 and 100 prospects at a time.");
            const imported = await action<{
              count?: number;
              imported?: number;
            }>("import", { rows });
            reload();
            form.reset();
            setFile(null);
            return (
              (imported.count ?? imported.imported ?? rows.length) +
              " prospect records processed."
            );
          });
        }}
      >
        {tab === "Add business" && (
          <>
            <Field label="Website">
              <input
                required
                name="url"
                placeholder="example.com"
                autoCapitalize="none"
              />
            </Field>
            <div className="wk-two">
              <Field label="Business name">
                <input name="name" placeholder="Company name" />
              </Field>
              <Field label="Industry">
                <input name="industry" placeholder="Roofing" />
              </Field>
              <Field label="Location">
                <input name="location" placeholder="Austin, TX" />
              </Field>
              <Field label="Public business contact">
                <input name="contact" placeholder="Email or phone" />
              </Field>
            </div>
          </>
        )}
        {tab === "Paste URLs" && (
          <Field
            label="Website URLs"
            hint="Enter one website per line. Up to 100 per import."
          >
            <textarea
              name="urls"
              rows={7}
              required
              placeholder={"roofing-company.com\nlandscaping-company.com"}
            />
          </Field>
        )}
        {tab === "Import CSV" && (
          <Field
            label="Prospect CSV"
            hint="Include a url column. Optional columns are name, industry, location and contact."
          >
            <input
              type="file"
              accept=".csv,text/csv"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Field>
        )}
        {task.feedback}
        <div>
          <Submit busy={task.busy}>
            {tab === "Add business" ? (
              <>
                <Plus size={15} />
                Save prospect
              </>
            ) : (
              <>
                <Upload size={15} />
                Import prospects
              </>
            )}
          </Submit>
        </div>
      </form>
    </Panel>
  );
}

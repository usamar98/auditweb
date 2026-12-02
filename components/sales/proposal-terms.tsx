"use client";
import { useState } from "react";
import Link from "next/link";
import { api, dateLabel, safeHttp } from "@/components/workspace/client";
import { Field, Panel, Submit, useTask } from "@/components/workspace/ui";
import type { OfferView, SalesTerms, ServicePackage } from "@/lib/sales/types";
const amount = (p: number, currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).format(p);
type Receipt = {
  revision: string;
  decision: string;
  package_name: string | null;
  created_at: string;
  agreed_terms: OfferView["offer"];
};
export function TermsEditor({
  id,
  prospectId,
  currency,
  initial,
  refresh,
}: {
  id: string;
  prospectId?: string;
  currency: string;
  initial?: SalesTerms | null;
  refresh: () => void;
}) {
  const [packages, setPackages] = useState<ServicePackage[]>(
      initial?.packages || [],
    ),
    [history, setHistory] = useState<Receipt[] | null>(null),
    task = useTask();
  const change = (i: number, value: Partial<ServicePackage>) =>
    setPackages((old) => old.map((p, j) => (i === j ? { ...p, ...value } : p)));
  return (
    <Panel title="Client response and deposit">
      <form
        className="wk-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void task.run(async () => {
            await api("/api/sales/terms", {
              id,
              enabled: f.has("enabled"),
              terms: f.get("terms"),
              packages,
              depositUrl: f.get("deposit") || null,
              reviewed: f.has("reviewed"),
            });
            refresh();
            return "Commercial terms saved.";
          });
        }}
      >
        <label className="wk-check">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={initial?.enabled}
          />
          Allow the holder of this proposal link to accept or decline the scope.
        </label>
        <Field
          label="Commercial terms"
          hint="Include an enabled pricing section in the proposal to make these terms visible."
        >
          <textarea
            required
            name="terms"
            maxLength={6000}
            rows={3}
            defaultValue={initial?.terms || ""}
          />
        </Field>
        <Field
          label="Agency deposit payment link (optional)"
          hint="The client sees this external checkout after accepting. The agency handles payment and confirmation."
        >
          <input
            type="url"
            name="deposit"
            placeholder="https://"
            defaultValue={initial?.depositUrl || ""}
          />
        </Field>
        {packages.map((p, i) => (
          <fieldset key={i}>
            <legend>Package {i + 1}</legend>
            <div className="wk-two">
              <Field label="Name">
                <input
                  required
                  value={p.name}
                  maxLength={64}
                  onChange={(e) => change(i, { name: e.target.value })}
                />
              </Field>
              <Field label={"Price (" + currency + ")"}>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={Number.isFinite(p.price) ? p.price : ""}
                  onChange={(e) => change(i, { price: e.target.valueAsNumber })}
                />
              </Field>
            </div>
            <Field label="Included deliverables">
              <textarea
                required
                value={p.scope}
                maxLength={1200}
                onChange={(e) => change(i, { scope: e.target.value })}
              />
            </Field>
            <button
              className="wk-text-link"
              type="button"
              onClick={() =>
                setPackages((old) => old.filter((_, j) => j !== i))
              }
            >
              Remove package
            </button>
          </fieldset>
        ))}
        {packages.length < 3 && (
          <div>
            <button
              className="wk-secondary"
              type="button"
              onClick={() =>
                setPackages((old) => [
                  ...old,
                  {
                    name:
                      ["Good", "Better", "Best"].find(
                        (title) => !old.some((p) => p.name === title),
                      ) || "",
                    scope: "",
                    price: NaN,
                  },
                ])
              }
            >
              Add service package
            </button>
          </div>
        )}
        <label className="wk-check">
          <input required name="reviewed" type="checkbox" />I have reviewed the
          scope, prices, and payment destination.
        </label>
        <div>
          <Submit busy={task.busy}>Save commercial terms</Submit>
        </div>
      </form>
      <button
        className="wk-text-link"
        disabled={task.busy}
        onClick={() =>
          task.run(async () => {
            setHistory(await api<Receipt[]>("/api/sales/terms?id=" + id));
          })
        }
      >
        View client responses
      </button>
      {history &&
        (!history.length ? (
          <p>No response recorded yet.</p>
        ) : (
          history.map((r) => (
            <details key={r.revision}>
              <summary>
                {dateLabel(r.created_at)} · {r.decision}{" "}
                {r.package_name && " · " + r.package_name}
              </summary>
              <p>{r.agreed_terms.terms}</p>
              {r.agreed_terms.sections.map((s, i) => (
                <p key={i}>
                  <strong>{s.title}</strong>
                  <br />
                  {s.body}
                </p>
              ))}
              {r.agreed_terms.price != null && (
                <p>{amount(r.agreed_terms.price, r.agreed_terms.currency)}</p>
              )}
              {r.agreed_terms.packages.map((p) => (
                <p key={p.name}>
                  {p.name} · {amount(p.price, r.agreed_terms.currency)} ·{" "}
                  {p.scope}
                </p>
              ))}
            </details>
          ))
        ))}
      {!!history?.length && prospectId && (
        <Link
          className="wk-secondary"
          href={"/dashboard/prospects/" + prospectId}
        >
          Update this prospect’s pipeline stage
        </Link>
      )}
      {task.feedback}
    </Panel>
  );
}
export function OfferResponse({
  token,
  initial,
}: {
  token: string;
  initial: OfferView;
}) {
  const [current, setCurrent] = useState(initial),
    [selected, setSelected] = useState(""),
    [decision, setDecision] = useState<"accepted" | "declined" | null>(null),
    task = useTask();
  const { offer } = current;
  return (
    <section>
      <h2>Review the offer</h2>
      <p style={{ whiteSpace: "pre-line" }}>{offer.terms}</p>
      {current.decision ? (
        <>
          <p role="status">
            A {current.decision === "accepted" ? "confirmation" : "decline"} was
            recorded for this version
            {current.packageName ? " · " + current.packageName : ""}.
          </p>
          {current.decision === "accepted" &&
            safeHttp(current.depositUrl || undefined) && (
              <a
                className="wk-primary"
                href={current.depositUrl!}
                target="_blank"
                rel="noreferrer"
              >
                Open agency deposit checkout
              </a>
            )}
        </>
      ) : (
        <>
          {offer.packages.length > 0 && (
            <fieldset>
              <legend>Select a service package</legend>
              {offer.packages.map((p) => (
                <label className="wk-check" key={p.name}>
                  <input
                    type="radio"
                    name="package"
                    value={p.name}
                    checked={selected === p.name}
                    onChange={() => {
                      setSelected(p.name);
                      setDecision(null);
                    }}
                  />
                  <span>
                    <strong>
                      {p.name} · {amount(p.price, offer.currency)}
                    </strong>
                    <br />
                    {p.scope}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {offer.price != null && !offer.packages.length && (
            <p>Project price · {amount(offer.price, offer.currency)}</p>
          )}
          <details>
            <summary>Review the included scope</summary>
            {offer.sections.map((s, i) => (
              <div key={i}>
                <strong>{s.title}</strong>
                <p style={{ whiteSpace: "pre-line" }}>{s.body}</p>
              </div>
            ))}
          </details>
          {!decision ? (
            <div className="wk-inline">
              <button
                className="wk-primary"
                disabled={!!offer.packages.length && !selected}
                onClick={() => setDecision("accepted")}
              >
                Accept proposal
              </button>
              <button
                className="wk-secondary"
                onClick={() => setDecision("declined")}
              >
                Decline proposal
              </button>
            </div>
          ) : (
            <div>
              <p>
                Confirm that you are authorized to{" "}
                {decision === "accepted" ? "accept" : "decline"} this version of
                the proposal
                {decision === "accepted" && selected
                  ? " with the " + selected + " package"
                  : ""}
                .
              </p>
              <div className="wk-inline">
                <button
                  className="wk-primary"
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      setCurrent(
                        await api<OfferView>(
                          "/api/sales/response/" + encodeURIComponent(token),
                          {
                            revision: current.revision,
                            decision,
                            packageName:
                              decision === "accepted" ? selected || null : null,
                            confirmed: true,
                          },
                        ),
                      );
                    })
                  }
                >
                  Confirm {decision === "accepted" ? "acceptance" : "decline"}
                </button>
                <button
                  className="wk-secondary"
                  disabled={task.busy}
                  onClick={() => setDecision(null)}
                >
                  Go back
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {task.feedback}
    </section>
  );
}

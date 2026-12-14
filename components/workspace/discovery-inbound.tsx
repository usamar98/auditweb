"use client";
import { useLeadResearch } from "./lead-research";
import { LeadLink as Link } from "./lead-navigation";
import { useWorkspace } from "./shell";
import { useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { api, dateLabel } from "./client";
import { Field, Loading, Panel, useResource, useTask } from "./ui";
import "./review-intake.css";

const endpoint = "/api/workspace/review-intake";
type Inbox = {
  token: string | null;
  hasMore: boolean;
  requests: {
    id: string;
    business_name: string;
    email: string;
    url: string;
    created_at: string;
    prospect_id: string | null;
  }[];
};

export function DiscoveryInbound() {
  const { reload } = useWorkspace();
  const research = useLeadResearch();
  const [page, setPage] = useState(0);
  const inbox = useResource<Inbox>(endpoint + "?page=" + page);
  const task = useTask();
  if (!inbox.data) return <Loading error={inbox.error} retry={inbox.reload} />;
  const { token, requests, hasMore } = inbox.data;
  const link = token
    ? new URL("/review-request/" + token, window.location.origin).href
    : "";
  function change(input: object, notice: string) {
    void task.run(async () => {
      const { prospectId } = await api<{ prospectId?: string }>(
        endpoint,
        input,
      );
      const result = prospectId ? await research.check(prospectId) : "";
      if (prospectId) reload();
      inbox.reload();
      return notice + " " + result;
    });
  }
  return (
    <div className="review-intake-panels">
      <Panel title="Your website review link">
        <p>
          Share this page with business owners who want you to review their
          website. Each request arrives in the inbox below.
        </p>
        {link && (
          <Field label="Public review link">
            <input
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
          </Field>
        )}
        <div className="wk-inline review-intake-controls">
          {link ? (
            <>
              <button
                className="wk-primary"
                disabled={task.busy}
                onClick={() =>
                  void task.run(async () => {
                    await navigator.clipboard.writeText(link);
                    return "Review link copied.";
                  })
                }
              >
                <Copy size={15} />
                Copy link
              </button>
              <a
                className="wk-secondary"
                href={link}
                target="_blank"
                rel="noreferrer"
              >
                Preview <ExternalLink size={14} />
              </a>
              <button
                className="wk-text-link"
                disabled={task.busy}
                onClick={() =>
                  change(
                    { action: "disable", token },
                    "Link disabled. Existing requests are available below.",
                  )
                }
              >
                Disable link
              </button>
            </>
          ) : (
            <button
              className="wk-primary"
              disabled={task.busy}
              onClick={() =>
                change({ action: "enable" }, "Your review link is ready.")
              }
            >
              Create review link
            </button>
          )}
        </div>
        {task.feedback}
        {inbox.error && (
          <p role="alert" className="wk-alert error">
            {inbox.error}
          </p>
        )}
      </Panel>
      <Panel
        title="Incoming review requests"
        accessory={
          <button className="wk-text-link" onClick={inbox.reload}>
            Refresh
          </button>
        }
      >
        <p>
          {requests.length
            ? "Each sender agreed to be contacted about this review. Saving a prospect uses no audit credits."
            : "Business owners who submit your form will appear here."}
        </p>
        <ul className="review-intake-list">
          {requests.map((row) => (
            <li key={row.id}>
              <div>
                <h3>{row.business_name}</h3>
                <a href={row.url} target="_blank" rel="noreferrer">
                  {new URL(row.url).hostname}
                </a>
                <p>
                  {row.email} · {dateLabel(row.created_at)}
                </p>
              </div>
              {row.prospect_id ? (
                <Link
                  className="wk-secondary"
                  href={"/dashboard/prospects/" + row.prospect_id}
                >
                  Open lead
                </Link>
              ) : (
                <button
                  disabled={task.busy}
                  className="wk-secondary"
                  onClick={() =>
                    change(
                      { action: "accept", id: row.id },
                      row.business_name + " saved to prospects.",
                    )
                  }
                >
                  Save to prospects
                </button>
              )}
            </li>
          ))}
        </ul>
        {(page > 0 || hasMore) && (
          <nav
            className="wk-inline review-intake-controls"
            aria-label="Inbox pages"
          >
            <button
              className="wk-secondary"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>Page {page + 1}</span>
            <button
              className="wk-secondary"
              disabled={!hasMore}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </Panel>
    </div>
  );
}

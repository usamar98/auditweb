"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Field,
  Heading,
  Panel,
  Loading,
  Table,
  useResource,
} from "../workspace/ui";
import { dateLabel } from "../workspace/client";
export type FinderView = "contacts" | "technology" | "comparison";
export function ResearchFinder({ view }: { view: FinderView }) {
  const [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState("");
  const r = useResource<{
    items: {
      id: string;
      name: string;
      url: string | null;
      industry: string | null;
      location: string | null;
      follow_up_at: string | null;
    }[];
  }>("/api/research?" + new URLSearchParams({ page: String(page), q: search }));
  const copy = {
    contacts: [
      "Business contact finder",
      "Find published business mailboxes, phone numbers and contact pages from a prospect’s website.",
    ],
    technology: [
      "Technology finder",
      "Inspect observed platform signatures, their source page and recommended services.",
    ],
    comparison: [
      "Competitor gap analysis",
      "Choose a prospect to compare its completed website audit with up to three competitors.",
    ],
  }[view];
  return (
    <>
      <Heading title={copy[0]} description={copy[1]} />
      <nav className="wk-tabs" aria-label="Prospect research tools">
        <Link
          aria-current={view === "contacts" ? "page" : undefined}
          href="/dashboard/research?view=contacts"
        >
          Business contacts
        </Link>
        <Link
          aria-current={view === "technology" ? "page" : undefined}
          href="/dashboard/research?view=technology"
        >
          Technologies
        </Link>
        <Link
          aria-current={view === "comparison" ? "page" : undefined}
          href="/dashboard/competitors"
        >
          Competitor comparisons
        </Link>
      </nav>
      <Panel title="Choose a prospect">
        <form
          className="wk-inline wk-form"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(query.trim());
            setPage(1);
          }}
        >
          <Field label="Business name">
            <input
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          <button className="wk-secondary">Search</button>
        </form>
        {!r.data ? (
          <Loading error={r.error} retry={r.reload} />
        ) : (
          <>
            {r.data.items.length ? (
              <Table head={["Business", "Industry", "Location", "Follow-up"]}>
                {r.data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        className="wk-text-link"
                        href={"/dashboard/prospects/" + p.id + "#" + view}
                      >
                        {p.name}
                      </Link>
                      <small>{p.url || "Website unknown"}</small>
                    </td>
                    <td>{p.industry || "Unknown"}</td>
                    <td>{p.location || "Unknown"}</td>
                    <td>{dateLabel(p.follow_up_at || undefined)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p>
                No matching prospects.{" "}
                <Link href="/dashboard/discover">Find a business</Link>
              </p>
            )}
            {(page > 1 || r.data.items.length === 40) && (
              <div className="wk-inline">
                <button
                  className="wk-secondary"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <span>Page {page}</span>
                <button
                  className="wk-secondary"
                  disabled={r.data.items.length < 40}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </Panel>
    </>
  );
}

"use client";

import Link from "next/link";
import { ArrowUpRight, Bookmark, Check, MapPin } from "lucide-react";
import type { Opportunity } from "@/lib/discovery/types";
import { action, api, dateLabel, safeHttp } from "./client";
import {useRouter} from "next/navigation";
import { useTask } from "./ui";

const presence = {
  not_listed: "No website listed",
  social_only: "Social profile only",
  website: "Website listed",
};
const priorities = {
  high: "High priority",
  medium: "Medium priority",
  review: "Review first",
};

export function Attribution({ sources }: { sources: string[] }) {
  const map = sources.includes("openstreetmap");
  const places = sources.includes("overture");
  if (!map && !places) return null;
  return (
    <div className="dc-credits">
      {map && (
        <a
          className="dc-attribution"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      )}
      {places && (
        <a
          className="dc-attribution"
          href="https://docs.overturemaps.org/attribution/#places"
          target="_blank"
          rel="noreferrer"
        >
          Overture Maps Foundation and its Places contributors
        </a>
      )}
      <a
        className="dc-attribution"
        href="https://www.geonames.org/"
        target="_blank"
        rel="noreferrer"
      >
        City locations by GeoNames
      </a>
    </div>
  );
}

export function OpportunityCard({
  item,
  saved,
  canSave,
  onChange,
}: {
  item: Opportunity;
  saved?: { prospectId: string | null; url?: string | null };
  canSave: boolean;
  onChange: () => void;
}) {
  const task = useTask();
  const router=useRouter();
  const link = item.url || item.socialUrl;
  const changed = saved?.url !== undefined && saved.url !== item.url;
  const remove = Boolean(saved) && !changed;
  return (
    <article className="dc-card">
      <div className="dc-card-header">
        <div>
          <span className="dc-presence">{presence[item.websiteStatus]}</span>
          <h3>{item.name}</h3>
          <p className="dc-place">
            <MapPin size={14} aria-hidden="true" />
            {item.location} · {item.industry}
            {typeof item.distanceKm === "number" &&
              ` · ${item.distanceKm.toLocaleString("en", { maximumFractionDigits: 1 })} km from city centre`}
          </p>
        </div>
        <span className="dc-priority" data-level={item.priority}>
          {priorities[item.priority]}
        </span>
      </div>
      <p className="dc-angle">{item.pitchAngle}</p>
      {item.pageSignals && <p className="wk-note">Homepage checked · {item.pageSignals.technologies.join(", ")||"Platform unknown"} · {item.pageSignals.contact?"Inquiry path observed":"No inquiry path in sampled HTML"}</p>}
      <ul className="dc-evidence" aria-label="Business evidence">
        {item.evidence.map((fact, index) => (
          <li key={fact.label + index}>
            <strong>{fact.label}</strong> {fact.detail}{" "}
            <a href={safeHttp(fact.url)} target="_blank" rel="noreferrer">
              Source <ArrowUpRight size={12} />
            </a>
            <small> · {dateLabel(fact.checkedAt)}</small>
          </li>
        ))}
      </ul>
      <div className="dc-card-foot">
        <div className="dc-links">
          <a href={safeHttp(item.sourceUrl)} target="_blank" rel="noreferrer">
            View listing <ArrowUpRight size={13} />
          </a>
          {link && (
            <a href={safeHttp(link)} target="_blank" rel="noreferrer">
              {item.url ? "Visit website" : "Visit social profile"}{" "}
              <ArrowUpRight size={13} />
            </a>
          )}
        </div>
        <div className="wk-inline">
          {saved?.prospectId&&<Link className="wk-text-link" href={"/dashboard/prospects/"+saved.prospectId}>Research business</Link>}
          {saved && !saved.prospectId && <button className="wk-text-link" disabled={task.busy} onClick={()=>task.run(async()=>{
            const r=await api<{id:string}>("/api/research",{action:"research-saved",listing:item.id});onChange();router.push("/dashboard/prospects/"+r.id);
          })}>Add to prospects</button>}
          {saved?.prospectId && item.url && !changed && (
            <Link
              className="wk-text-link"
              href={
                "/dashboard/audits/new?" +
                new URLSearchParams({
                  prospect: saved.prospectId,
                  name: item.name,
                })
              }
            >
              Review audit · 1 credit
            </Link>
          )}
          <button
            className="wk-secondary"
            disabled={task.busy || !canSave}
            aria-label={
              (changed
                ? "Update saved lead: "
                : remove
                  ? "Remove from shortlist: "
                  : "Save lead: ") + item.name
            }
            onClick={() =>
              task.run(async () => {
                if (remove) await action("unsave-opportunity", { id: item.id });
                else await action("save-opportunity", { opportunity: item });
                onChange();
                if (changed) return "Updated the website on your saved lead.";
                return remove
                  ? "Removed from your shortlist."
                  : "Added to your shortlist.";
              })
            }
          >
            {saved ? <Check size={14} /> : <Bookmark size={14} />}
            {changed
              ? "Update saved lead"
              : remove
                ? "Saved · remove"
                : "Save lead"}
          </button>
        </div>
      </div>
      {task.feedback}
    </article>
  );
}

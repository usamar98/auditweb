"use client";
import { useLeadResearch } from "./lead-research";

import { LeadLink as Link } from "./lead-navigation";
import {
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  Megaphone,
  Telescope,
} from "lucide-react";
import { adPlatformLabels } from "@/lib/agency/ad-search-types";
import type { SourceLead, SourceView } from "@/lib/discovery/combined";
import { budget } from "@/lib/radar/budget";
import { radarSourceLabels } from "@/lib/radar/model";
import type { BuyerResult } from "@/lib/server/discovery-buyers";
import { AdSourceNotices, AdvertiserCard } from "./advertiser-search";
import { api, dateLabel, safeHttp } from "./client";
import { useTask } from "./ui";
import type { MarketSearch } from "./use-discovery-search";

const sourceLabels = {
  all: "All results",
  local: "Local businesses",
  buyers: "Active Buyer Radar",
  ads: "Ad opportunities",
};

export function SourceSummary({
  run,
  view,
  choose,
  counts,
}: {
  run: MarketSearch;
  view: SourceView;
  choose: (view: SourceView) => void;
  counts: { buyers: number; ads: number };
}) {
  const keys = (["local", "buyers", "ads"] as const).filter((key) => run[key]);
  const pending = keys.filter((key) => !run[key]?.data && !run[key]?.error);
  const total = { ...counts, local: run.local.data?.results.length ?? 0 };
  const include = (key: SourceView) => view === "all" || key === view;
  return (
    <>
      {keys.length > 1 && (
        <div
          className="dc-filters dc-source-filters"
          role="group"
          aria-label="Filter by lead source"
        >
          <button
            type="button"
            aria-pressed={view === "all"}
            onClick={() => choose("all")}
          >
            All results
          </button>
          {keys.map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              onClick={() => choose(key)}
            >
              {sourceLabels[key]}{" "}
              <span className="dc-count">
                {run[key]?.error
                  ? "Unavailable"
                  : pending.includes(key)
                    ? "…"
                    : total[key]}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="dc-source-notes" role="status">
        {pending.length > 0 && (
          <p>Searching {pending.map((key) => sourceLabels[key]).join(", ")}…</p>
        )}
        {keys.map(
          (key) =>
            include(key) &&
            run[key]?.error && (
              <p key={key}>
                <strong>{sourceLabels[key]} unavailable.</strong>{" "}
                {run[key]?.error}
              </p>
            ),
        )}
        {include("buyers") &&
          run.buyers?.data &&
          (counts.buyers === 0 ? (
            <p>
              No active buyer requests matched this niche and city.{" "}
              {run.buyers.data.coverage ??
                "Radar covers UK tenders and verified workspace requests."}
            </p>
          ) : (
            <p>
              Radar matches the buyer’s published city.{" "}
              {run.buyers.data.coverage}{" "}
              {run.buyers.data.total > run.buyers.data.results.length &&
                "Showing the 20 highest-ranked requests."}
            </p>
          ))}
        {include("ads") && run.ads?.data && (
          <>
            <p>
              {counts.ads === 0
                ? "No matching advertisers found in "
                : "Ads shown for "}
              {run.ads.data.location}. Ad targeting may differ from the business
              address.
            </p>
            <AdSourceNotices sources={run.ads.data.sources} />
          </>
        )}
      </div>
    </>
  );
}

function BuyerEvidence({
  item,
  onChange,
}: {
  item: BuyerResult;
  onChange: (row: BuyerResult) => void;
}) {
  const task = useTask();
  const research = useLeadResearch();
  function update(action: "save" | "unsave" | "prospect") {
    void task.run(async () => {
      const { prospectId } = await api<{ prospectId: string | null }>(
        "/api/radar",
        { action, id: item.id },
      );
      const notice =
        action === "prospect" && item.website && prospectId
          ? await research.check(prospectId)
          : "";
      onChange({
        ...item,
        saved: action !== "unsave",
        prospectId: prospectId || item.prospectId,
      });
      return notice;
    });
  }
  return (
    <div className="dc-buyer-detail">
      <p>{item.evidence}</p>
      <p className="wk-note">
        {item.source === "manual"
          ? "Workspace request"
          : radarSourceLabels[item.source]}{" "}
        · {item.location}, {item.country} · Checked{" "}
        {dateLabel(item.verifiedAt ?? undefined)} · Budget {budget(item)}
      </p>
      <div className="dc-links">
        <a href={safeHttp(item.sourceUrl)} target="_blank" rel="noreferrer">
          View request <ArrowUpRight size={13} />
        </a>
        {item.website && (
          <a href={safeHttp(item.website)} target="_blank" rel="noreferrer">
            Buyer website <ArrowUpRight size={13} />
          </a>
        )}
      </div>
      <div className="wk-inline">
        <button
          type="button"
          className="wk-secondary"
          disabled={task.busy}
          onClick={() => update(item.saved ? "unsave" : "save")}
        >
          <Bookmark size={14} />
          {item.saved ? "Remove Radar bookmark" : "Save to Radar"}
        </button>
        {item.prospectId ? (
          <Link
            className="wk-text-link"
            href={"/dashboard/prospects/" + encodeURIComponent(item.prospectId)}
          >
            Open saved prospect
          </Link>
        ) : (
          <button
            type="button"
            className="wk-primary"
            disabled={task.busy}
            onClick={() => update("prospect")}
          >
            Add to prospects
          </button>
        )}
      </div>
      {task.feedback}
    </div>
  );
}

export function SourceEvidence({
  leads,
  related = false,
  savedAds,
  onBuyer,
  onAd,
}: {
  leads: SourceLead[];
  related?: boolean;
  savedAds?: Record<string, string>;
  onBuyer: (buyer: BuyerResult) => void;
  onAd: (ad: string, id: string) => void;
}) {
  if (!leads.length) return null;
  return (
    <div className={related ? "dc-extra-leads dc-related" : "dc-extra-leads"}>
      {related && <small>Also found on this website domain</small>}
      {leads.map((lead) => {
        const buyer = lead.source === "buyers" ? lead.item : null;
        const ad = lead.source === "ads" ? lead.item : null;
        const Icon = buyer ? Telescope : Megaphone;
        return (
          <details className="dc-source-lead" key={lead.source + lead.item.id}>
            <summary>
              <span className="dc-source-kind">
                <Icon size={15} aria-hidden="true" />
                {buyer ? "Active buyer" : "Advertiser"}
              </span>
              <span>
                <strong>{buyer?.buyer || buyer?.title || ad?.business}</strong>
                <small>
                  {buyer
                    ? buyer.buyer
                      ? buyer.title
                      : buyer.service || "Verified request"
                    : ad?.headline || ad?.domain}
                </small>
              </span>
              <small>
                {buyer
                  ? buyer.deadline
                    ? "Due " + dateLabel(buyer.deadline)
                    : "Open request"
                  : ad &&
                    ad.placements
                      .map((p) => adPlatformLabels[p.platform])
                      .join(" · ")}
              </small>
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            {buyer && <BuyerEvidence item={buyer} onChange={onBuyer} />}
            {ad && (
              <AdvertiserCard
                item={ad}
                savedId={savedAds?.[ad.id]}
                onSaved={(id) => onAd(ad.id, id)}
              />
            )}
          </details>
        );
      })}
    </div>
  );
}

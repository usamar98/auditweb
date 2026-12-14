"use client";

import { useState } from "react";
import type { AdSearchResponse } from "@/lib/agency/ad-search-types";
import type { SourceSelection } from "@/lib/discovery/combined";
import type { DiscoveryWin } from "@/lib/discovery/market-types";
import type {
  DiscoveryQuery,
  DiscoverySearchResult,
} from "@/lib/discovery/types";
import type { BuyerResult, BuyerResults } from "@/lib/server/discovery-buyers";
import type { SearchDraft } from "./discovery-search";
import { action, api, errorText } from "./client";
import { useTask } from "./ui";

type SourceData = {
  local: DiscoverySearchResult;
  buyers: BuyerResults;
  ads: AdSearchResponse;
};
type Part<T> = { data?: T; error?: string };
export type MarketSearch = {
  search: DiscoveryQuery;
  draft: SearchDraft;
  seed?: DiscoveryWin;
  local: Part<DiscoverySearchResult>;
  buyers?: Part<BuyerResults>;
  ads?: Part<AdSearchResponse>;
  savedAds?: Record<string, string>;
};

// Each source retains its own permissions, quota checks and signed save format.
// Render completed sources without waiting for slow sites or live ad lookups.
export function useDiscoverySearch() {
  const [result, setResult] = useState<MarketSearch | null>(null);
  const task = useTask();
  function start(
    search: DiscoveryQuery,
    draft: SearchDraft,
    sources: SourceSelection,
    seed?: DiscoveryWin,
  ) {
    return task.run(async () => {
      setResult({
        search,
        draft,
        seed,
        local: {},
        buyers: sources.buyers ? {} : undefined,
        ads: sources.ads ? {} : undefined,
      });
      function update(patch: Partial<MarketSearch>) {
        setResult((current) =>
          current?.search === search ? { ...current, ...patch } : current,
        );
      }
      async function load<K extends keyof SourceData>(
        key: K,
        request: Promise<SourceData[K]>,
      ) {
        try {
          const data = await request;
          update({ [key]: { data } });
        } catch (err) {
          update({ [key]: { error: errorText(err) } });
        }
      }
      const { industry, city, country, language } = search;
      await Promise.all([
        load(
          "local",
          action<DiscoverySearchResult>(
            draft.seed ? "similar-opportunities" : "discover",
            draft.seed ? { ...search, id: draft.seed } : search,
          ),
        ),
        sources.buyers &&
          load(
            "buyers",
            api<BuyerResults>(
              "/api/radar/discover?" +
                new URLSearchParams({
                  industry,
                  city,
                  country,
                  ...(language && { language }),
                }),
            ),
          ),
        sources.ads &&
          load(
            "ads",
            api<AdSearchResponse>("/api/workspace/ad-opportunities/search", {
              niche: industry,
              language,
              city,
              country,
              locationKind: "city",
            }),
          ),
      ]);
    });
  }
  function updateBuyer(item: BuyerResult) {
    setResult((current) => {
      const data = current?.buyers?.data;
      if (!data || !current || current.search !== result?.search)
        return current;
      return {
        ...current,
        buyers: {
          data: {
            ...data,
            results: data.results.map((row) =>
              row.id === item.id ? item : row,
            ),
          },
        },
      };
    });
  }
  function saveAd(id: string, prospect: string) {
    setResult((current) =>
      current && current.search === result?.search
        ? { ...current, savedAds: { ...current.savedAds, [id]: prospect } }
        : current,
    );
  }
  return {
    result,
    start,
    updateBuyer,
    saveAd,
    busy: task.busy,
    clear: () => setResult(null),
  };
}

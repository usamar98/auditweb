"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  Compass,
  Inbox,
  MapPin,
  Search,
  Upload,
} from "lucide-react";
import type {
  DiscoveryQuery,
  DiscoverySearchResult,
  Opportunity,
} from "@/lib/discovery/types";
import type { DiscoveryHub } from "@/lib/discovery/market-types";
import {
  DEFAULT_DISCOVERY_RADIUS_KM,
  DISCOVERY_RADII_KM,
  DISCOVERY_RESULT_LIMIT,
} from "@/lib/discovery/limits";
import { DiscoveryInbound } from "./discovery-inbound";
import {emptyResearchFilters,discoveryPresets,matchesResearchFilters,type ResearchFilters} from "@/lib/discovery/research-filters";
import type {ProspectSignals} from "./types";
import { action, api, dateLabel } from "./client";
import { OpportunityCard, Attribution } from "./opportunity-card";
import { ProspectImport } from "./prospect-import";
import { useWorkspace } from "./shell";
import {
  Empty,
  Field,
  Heading,
  Loading,
  Panel,
  Submit,
  useResource,
  useTask,
} from "./ui";

const sections = [
  { title: "Find opportunities", icon: Compass },
  { title: "Shortlist", icon: Bookmark },
  { title: "Market watches", icon: Bell },
  { title: "Inbound requests", icon: Inbox },
  { title: "Import", icon: Upload },
] as const;
type Section = (typeof sections)[number]["title"];

const niches = [
  "Roofing",
  "Plumbing",
  "HVAC",
  "Landscaping",
  "Cleaning",
  "Electricians",
  "Dentists",
  "Hair salons",
  "Restaurants",
];
const filters = {
  all: "All businesses",
  not_listed: "No website listed",
  social_only: "Social profile only",
  website: "Website listed",
};
type Filter = keyof typeof filters;

function countryCode(value?: string) {
  if (!value) return "US";
  const text = value.trim().toUpperCase();
  if (text === "UK") return "GB";
  if (/^[A-Z]{2}$/.test(text)) return text;
  const names = new Intl.DisplayNames(["en"], {
    type: "region",
    fallback: "none",
  });
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (names.of(code)?.toUpperCase() === text) return code;
    }
  }
  return "";
}

function CityField({
  city,
  country,
  preferences,
  onChange,
}: {
  city: string;
  country: string;
  preferences: string[];
  onChange: (city: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [options, setOptions] = useState<{
    key: string;
    cities: string[];
  } | null>(null);
  const query = new URLSearchParams({ q: city.trim(), country }).toString();
  useEffect(() => {
    if (!focused || city.trim().length < 2 || country.length !== 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api<{ cities: string[] }>(
        "/api/workspace/discovery-cities?" + query,
        undefined,
        controller.signal,
      )
        .then((data) => {
          if (!controller.signal.aborted)
            setOptions({ key: query, cities: data.cities });
        })
        .catch(() => {
          /* Typed cities remain valid if suggestions are unavailable. */
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [city, country, focused, query]);
  const suggestions = new Set([
    ...preferences,
    ...(options?.key === query ? options.cities : []),
  ]);
  return (
    <>
      <Field label="City">
        <div className="dc-input">
          <MapPin size={16} />
          <input
            required
            maxLength={120}
            list="discovery-cities"
            placeholder="e.g. Austin"
            value={city}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      </Field>
      <datalist id="discovery-cities">
        {[...suggestions].map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}

function MarketWatches({
  hub,
  onChange,
  selectMarket,
}: {
  hub: DiscoveryHub;
  onChange: () => void;
  selectMarket: (market: DiscoveryQuery) => void;
}) {
  const task = useTask();
  return (
    <Panel title="Market watches">
      {hub.markets.length === 0 ? (
        <Empty title="Follow a niche in your city">
          Run a search, then choose Watch this market to check for new
          businesses each week.
        </Empty>
      ) : (
        <div className="dc-markets">
          {hub.markets.map((market) => (
            <div className="dc-market" key={market.id}>
              <div>
                <h3>
                  {market.industry} · {market.city}, {market.country} ·{" "}
                  {market.radiusKm} km
                </h3>
                <p>
                  {market.lastCheckedAt
                    ? "Last checked " + dateLabel(market.lastCheckedAt)
                    : "First check pending"}{" "}
                  · Next check {dateLabel(market.nextCheckAt)}
                </p>
                {market.lastError && <p role="status">{market.lastError}</p>}
              </div>
              <div className="wk-inline">
                <button
                  className="wk-secondary"
                  onClick={() => selectMarket(market)}
                >
                  Use this market
                </button>
                <button
                  className="wk-text-link"
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      await action("unwatch-market", { id: market.id });
                      onChange();
                      return "Market watch stopped.";
                    })
                  }
                >
                  Stop watching
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {task.feedback}
    </Panel>
  );
}

export function Discover() {
  const { data, reload } = useWorkspace();
  const [section, setSection] = useState<Section>("Find opportunities");
  const [savedPage, setSavedPage] = useState(1);
  const [industry, setIndustry] = useState(
    data.preferences.industries?.[0] ?? "",
  );
  const [city, setCity] = useState(data.preferences.cities?.[0] ?? "");
  const [country, setCountry] = useState(() =>
    countryCode(data.preferences.countries?.[0]),
  );
  const [radiusKm, setRadiusKm] = useState<
    NonNullable<DiscoveryQuery["radiusKm"]>
  >(DEFAULT_DISCOVERY_RADIUS_KM);
  const [seed, setSeed] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [researchFilters,setResearchFilters]=useState<ResearchFilters>(emptyResearchFilters);
  const [region,setRegion]=useState("");
  const [result, setResult] = useState<{
    search: DiscoveryQuery;
    response: DiscoverySearchResult;
    fromWin: boolean;
  } | null>(null);
  const params = new URLSearchParams({ page: String(savedPage) });
  result?.response.results.forEach((item) => params.append("id", item.id));
  const hub = useResource<DiscoveryHub>(
    "/api/workspace/discovery-hub?" + params,
  );
  const searchTask = useTask(),
    watchTask = useTask();
  const refreshing = () => {
    hub.reload();
    reload();
  };
  const stored = hub.data;
  const saved = new Map(Object.entries(stored?.membership ?? {}));
  stored?.saved.forEach((item) => saved.set(item.id, item));
  const ids=(result?.response.results||[]).map(r=>saved.get(r.id)?.prospectId).filter(Boolean);
  const known=useResource<Record<string,ProspectSignals>>("/api/prospect-intelligence?ids="+ids.join(","));
  const changeFilter=(key:keyof ResearchFilters,value:string)=>setResearchFilters(current=>({...current,[key]:value}));
  const watch =
    result &&
    stored?.markets.find(
      (m) =>
        m.country === result.search.country &&
        m.radiusKm === result.search.radiusKm &&
        m.city.toLowerCase() === result.search.city.toLowerCase() &&
        m.industry.toLowerCase() === result.search.industry.toLowerCase(),
    );
  const selectMarket = (market: DiscoveryQuery) => {
    setIndustry(market.industry);
    setCity(market.city);
    setCountry(market.country ?? "US");
    setRadiusKm(market.radiusKm ?? DEFAULT_DISCOVERY_RADIUS_KM);
    setSeed("");
    setRegion("");
    setResearchFilters(emptyResearchFilters);
    setResult(null);
    setSection("Find opportunities");
  };
  const cards = (items: Opportunity[]) => (
    <>
      <div className="dc-cards">
        {items.map((item) => (
          <OpportunityCard
            key={item.id}
            item={item}
            saved={saved.get(item.id)}
            canSave={!!stored?.storageReady}
            onChange={refreshing}
          />
        ))}
      </div>
      <Attribution sources={items.map((item) => item.source)} />
    </>
  );
  const showStorage = () =>
    !stored ? (
      <Loading error={hub.error} retry={hub.reload} />
    ) : !stored.storageReady ? (
      <p role="status" className="wk-alert">
        Saving leads and watching markets will be available when the workspace
        database update is applied.
      </p>
    ) : null;
  const visible =
    result?.response.results.filter(
      (item) => (filter === "all" || item.websiteStatus === filter) && matchesResearchFilters(item,researchFilters,known.data?.[saved.get(item.id)?.prospectId||""]),
    ) ?? [];
  return (
    <>
      <Heading
        title="Discover"
        description="Find local businesses you can help, check the evidence, and shortlist the ones worth pitching."
      />
      <nav className="wk-tabs dc-nav" aria-label="Discovery views">
        {sections.map(({ title, icon: Icon }) => (
          <button
            key={title}
            type="button"
            aria-pressed={section === title}
            onClick={() => setSection(title)}
          >
            <Icon size={15} aria-hidden="true" />
            {title}
          </button>
        ))}
      </nav>
      {section === "Find opportunities" && (
        <>
          <section className="wk-panel dc-search">
            <div className="dc-search-heading">
              <span className="dc-compass">
                <Compass aria-hidden="true" size={24} />
              </span>
              <div>
                <h2>Find opportunities</h2>
                <p>
                  Choose the type of business and the city you want to pitch.
                </p>
              </div>
            </div>
            <form
              className="wk-form"
              onSubmit={(e) => {
                e.preventDefault();
                const query = {
                  industry: industry.trim(),
                  city: region.trim()&&!city.includes(",")?city.trim()+", "+region.trim():city.trim(),
                  country: country.trim().toUpperCase(),
                  radiusKm,
                };
                void searchTask.run(async () => {
                  setResult(null);
                  setFilter("all");
                  const response = await action<DiscoverySearchResult>(
                    seed ? "similar-opportunities" : "discover",
                    seed ? { ...query, id: seed } : query,
                  );
                  setResult({
                    search: query,
                    response,
                    fromWin: Boolean(seed),
                  });
                });
              }}
            >
              <fieldset disabled={searchTask.busy} className="dc-fields">
                <Field label="Business niche">
                  <div className="dc-input">
                    <BriefcaseBusiness size={16} />
                    <input
                      required
                      maxLength={80}
                      list="discovery-niches"
                      placeholder="e.g. Roofing"
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                    />
                  </div>
                </Field>
                <datalist id="discovery-niches">
                  {[
                    ...new Set([
                      ...(data.preferences.industries || []),
                      ...niches,
                    ]),
                  ].map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
                <CityField
                  city={city}
                  country={country}
                  preferences={data.preferences.cities ?? []}
                  onChange={setCity}
                />
                <Field label="Country code">
                  <input
                    required
                    aria-label="Country code"
                    title="Two-letter country code"
                    pattern="[A-Za-z]{2}"
                    maxLength={2}
                    placeholder="US"
                    value={country}
                    onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  />
                </Field>
                <Field label="Search radius">
                  <select
                    value={radiusKm}
                    onChange={(e) => {
                      const radius = DISCOVERY_RADII_KM.find(
                        (km) => km === Number(e.target.value),
                      );
                      if (radius !== undefined) setRadiusKm(radius);
                    }}
                  >
                    {DISCOVERY_RADII_KM.map((km) => (
                      <option key={km} value={km}>
                        {km} km
                      </option>
                    ))}
                  </select>
                </Field>
              </fieldset>
              <details><summary>Service presets and region</summary><div className="wk-two">
                <Field label="Service preset"><select defaultValue="" onChange={e=>{const preset=discoveryPresets.find(x=>x.name===e.target.value);if(preset){setIndustry(preset.industry);setResearchFilters({...emptyResearchFilters,...preset.filters});setResult(null);}else setResearchFilters(emptyResearchFilters);}}>
                  <option value="">Custom search</option>{discoveryPresets.map(p=><option key={p.name}>{p.name}</option>)}</select></Field>
                <Field label="State or region code" hint="Optional, for cities with the same name."><input value={region} maxLength={12} placeholder="e.g. TX" onChange={e=>setRegion(e.target.value)}/></Field>
              </div></details>
              {Boolean(stored?.wins.length) && (
                <Field label="Find more like a won client">
                  <select
                    disabled={searchTask.busy}
                    value={seed}
                    onChange={(e) => {
                      setSeed(e.target.value);
                      const win = stored?.wins.find(
                        (w) => w.id === e.target.value,
                      );
                      if (win?.industry) setIndustry(win.industry);
                      if (win?.city) setCity(win.city);
                      if (win?.country) setCountry(win.country);
                      if (win?.radiusKm) setRadiusKm(win.radiusKm);
                    }}
                  >
                    <option value="">Choose a client (optional)</option>
                    {stored?.wins.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <div className="wk-inline">
                <Submit busy={searchTask.busy}>
                  <Search size={16} />
                  Find businesses
                </Submit>
                <small>
                  Up to {DISCOVERY_RESULT_LIMIT} businesses per search.{" "}
                  {data.workspace.plan === "free" &&
                    "Free includes 3 searches per month. "}
                  Searches use no audit credits.
                </small>
              </div>
              {searchTask.feedback}
            </form>
          </section>
          {result && (
            <Panel title={result.search.industry + " in " + result.search.city}>
              <div className="dc-results-toolbar">
                <p role="status">
                  {result.response.results.length}{" "}
                  {result.response.results.length === 1
                    ? "business"
                    : "businesses"}{" "}
                  found within {result.search.radiusKm} km
                  {result.response.marketLabel &&
                    " · " + result.response.marketLabel}{" "}
                  · Checked {dateLabel(result.response.checkedAt)}
                  {result.response.coverage && (
                    <small className="dc-coverage">
                      {result.response.coverage}
                    </small>
                  )}
                </p>
                {stored?.storageReady &&
                  data.workspace.plan !== "free" &&
                  (watch ? (
                    <button
                      className="wk-secondary"
                      onClick={() => setSection("Market watches")}
                    >
                      <Bell size={14} />
                      Watching market
                    </button>
                  ) : (
                    <button
                      className="wk-secondary"
                      disabled={watchTask.busy}
                      onClick={() =>
                        watchTask.run(async () => {
                          await action("watch-market", {
                            ...result.search,
                            baseline: result.fromWin
                              ? []
                              : result.response.results,
                          });
                          hub.reload();
                          return "Weekly market watch saved.";
                        })
                      }
                    >
                      <Bell size={14} />
                      Watch this market
                    </button>
                  ))}
              </div>
              {stored?.storageReady &&
                data.workspace.plan !== "free" &&
                !watch && (
                  <p className="wk-note">
                    Weekly watches use one discovery search per check.
                  </p>
                )}
              {watchTask.feedback}
              {result.response.results.length > 0 && (
                <>
                  <div
                    className="dc-filters"
                    aria-label="Filter by web presence"
                  >
                    {(Object.keys(filters) as Filter[]).map((key) => (
                      <button
                        key={key}
                        aria-pressed={filter === key}
                        onClick={() => setFilter(key)}
                      >
                        {filters[key]}
                      </button>
                    ))}
                  </div>
                  {showStorage()}
                  <details><summary>Research filters</summary><p className="wk-note">Measured filters use checked homepages and existing audits. Listings with unknown evidence are excluded while a filter is active.</p>
                    <div className="wk-two">{([
                      ["technology","Platform",["WordPress","Shopify","WooCommerce","Webflow","Wix","Squarespace"]],
                      ["minReviews","Minimum public review count",["10","25","50","100"]],
                      ["performance","Measured mobile score below",["50","70","90"]],
                      ["contact","Observed inquiry path",["present","absent"]],
                      ["issue","Page issue",["booking","viewport","Form fields need labels","Page title missing"]],
                      ["activity","Business activity",["Confirmed advertising activity"]],
                    ] as [keyof ResearchFilters,string,string[]][]).map(([key,label,options])=><Field key={key} label={label}><select value={researchFilters[key]} onChange={e=>changeFilter(key,e.target.value)}><option value="">Any</option>{options.map(o=><option key={o} value={o}>{o==="booking"?"Booking link absent from checked page":o==="viewport"?"Mobile viewport missing":o}</option>)}</select></Field>)}</div>
                    <button type="button" className="wk-text-link" onClick={()=>setResearchFilters(emptyResearchFilters)}>Clear research filters</button></details>
                </>
              )}
              {visible.length ? (
                cards(visible)
              ) : (
                <Empty
                  title={
                    result.response.results.length
                      ? "No matches for this filter"
                      : "No listings found for this search"
                  }
                >
                  {result.response.results.length
                    ? "Choose All businesses to see the other listings."
                    : "Try a nearby city or a broader niche. Directory coverage varies by market."}
                </Empty>
              )}
            </Panel>
          )}
        </>
      )}
      {section === "Shortlist" &&
        (showStorage() || (
          <Panel title="Saved opportunities">
            {stored?.saved.length ? (
              cards(stored.saved)
            ) : (
              <Empty title="No saved leads on this page">
                Choose Save lead on a search result to keep its evidence here.
              </Empty>
            )}
            {stored && (savedPage > 1 || stored.savedTotal > 40) && (
              <div className="wk-inline dc-pager">
                <button
                  className="wk-secondary"
                  disabled={savedPage === 1}
                  onClick={() => setSavedPage((p) => p - 1)}
                >
                  Previous
                </button>
                <span>Page {savedPage}</span>
                <button
                  className="wk-secondary"
                  disabled={savedPage * 40 >= stored.savedTotal}
                  onClick={() => setSavedPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </Panel>
        ))}
      {section === "Market watches" &&
        (showStorage() ||
          (stored && (
            <>
              {data.workspace.plan === "free" ? (
                <Panel title="Weekly market watches">
                  <p>
                    Lifetime and Monthly access include scheduled searches for
                    new matches in your market.
                  </p>
                  <Link className="wk-text-link" href="/dashboard/billing">
                    See workspace plans
                  </Link>
                </Panel>
              ) : (
                <MarketWatches
                  hub={stored}
                  onChange={hub.reload}
                  selectMarket={selectMarket}
                />
              )}
              {stored.markets.length > 0 && (
                <Panel title="New since your first check">
                  {stored.matches.length ? (
                    cards([
                      ...new Map(
                        stored.matches.map((m) => [
                          m.opportunity.id,
                          m.opportunity,
                        ]),
                      ).values(),
                    ])
                  ) : (
                    <Empty title="No new matches yet">
                      The first check establishes your starting list. New
                      businesses that appear in later checks show up here.
                    </Empty>
                  )}
                </Panel>
              )}
            </>
          )))}
      {section === "Inbound requests" && <DiscoveryInbound />}
      {section === "Import" && <ProspectImport />}
    </>
  );
}

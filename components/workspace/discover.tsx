"use client";

import { useEffect, useRef, useState } from "react";
import { countryCode } from "./market-fields";
import { DiscoverySearch, type SearchDraft } from "./discovery-search";
import { useDiscoverySearch } from "./use-discovery-search";
import { SourceEvidence, SourceSummary } from "./discovery-sources";
import {
  groupDiscovery,
  type SourceLead,
  type SourceView,
} from "@/lib/discovery/combined";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { LeadLink, useLeadRouter } from "./lead-navigation";
import {
  LeadResearch,
  ContactPreference,
  useLeadResearch,
} from "./lead-research";
import { LeadWorkspace } from "./lead-panel";
import {
  contactChannel,
  directContact,
  leadPresence,
  presenceLabels,
} from "@/lib/discovery/lead";
import {
  Bell,
  Bookmark,
  ChevronDown,
  Compass,
  Users,
  Telescope,
  Megaphone,
  Inbox,
  Search,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import type { DiscoveryQuery, Opportunity } from "@/lib/discovery/types";
import type { DiscoveryHub } from "@/lib/discovery/market-types";
import {
  DEFAULT_DISCOVERY_RADIUS_KM,
  DISCOVERY_RADII_KM,
} from "@/lib/discovery/limits";
import { DiscoveryInbound } from "./discovery-inbound";
import {
  emptyResearchFilters,
  discoveryPresets,
  matchesResearchFilters,
  type ResearchFilters,
} from "@/lib/discovery/research-filters";
import type { ProspectSignals } from "./types";
import { action, dateLabel } from "./client";
import { OpportunityCard, Attribution } from "./opportunity-card";
import { ProspectImport } from "./prospect-import";
import { useWorkspace } from "./shell";
import {
  Empty,
  Field,
  Heading,
  Loading,
  Panel,
  useResource,
  useTask,
} from "./ui";

const Prospects = dynamic(
  () => import("./prospects").then((m) => m.Prospects),
  { loading: () => <Loading /> },
);
const Monitoring = dynamic(() => import("./manage").then((m) => m.Monitoring), {
  loading: () => <Loading />,
});

const sections = [
  { key: "discover", title: "Discover", compact: "Find", icon: Compass },
  { key: "saved", title: "Saved", compact: "Saved", icon: Bookmark },
  { key: "pipeline", title: "Pipeline", compact: "Pipeline", icon: Users },
  { key: "alerts", title: "Alerts", compact: "Alerts", icon: Bell },
  { key: "inbound", title: "Inbound requests", compact: "Inbox", icon: Inbox },
] as const;
type Section = (typeof sections)[number]["key"] | "import";

const filters = {
  all: "All businesses",
  ...presenceLabels,
};
type Filter = keyof typeof filters;

const researchFields: [keyof ResearchFilters, string, string[]][] = [
  [
    "technology",
    "Platform",
    ["WordPress", "Shopify", "WooCommerce", "Webflow", "Wix", "Squarespace"],
  ],
  ["minReviews", "Minimum public review count", ["10", "25", "50", "100"]],
  ["performance", "Measured mobile score below", ["50", "70", "90"]],
  ["contact", "Observed inquiry path", ["present", "absent"]],
  [
    "issue",
    "Page issue",
    ["booking", "viewport", "Form fields need labels", "Page title missing"],
  ],
  ["activity", "Business activity", ["Confirmed advertising activity"]],
];

function optionLabel(value: string) {
  if (value === "booking") return "Booking link absent from checked page";
  if (value === "viewport") return "Mobile viewport missing";
  return value;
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
                  {market.radiusKm === null
                    ? "No radius"
                    : market.radiusKm + " km"}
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

export function Discover(props: {
  mapsLimit?: number;
  adsConfigured?: boolean;
}) {
  const prospect = useSearchParams().get("prospect");
  return (
    <LeadResearch>
      <LeadWorkspace initialProspect={prospect || undefined}>
        <LeadViews {...props} />
      </LeadWorkspace>
    </LeadResearch>
  );
}

function LeadViews({
  mapsLimit = 0,
  adsConfigured = false,
}: {
  mapsLimit?: number;
  adsConfigured?: boolean;
}) {
  const { data, reload } = useWorkspace();
  const paid = data.workspace.plan !== "free";
  const [enabled, setEnabled] = useState({ buyers: true, ads: true });
  const sources = {
    buyers: paid && enabled.buyers,
    ads: paid && adsConfigured && enabled.ads,
  };
  const [view, setView] = useState<SourceView>("all");
  const router = useLeadRouter();
  const research = useLeadResearch();
  const [channel, setChannel] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [done, setDone] = useState(0);
  const [order, setOrder] = useState("priority");
  const bulk = useTask();
  const path = usePathname();
  const searchParams = useSearchParams();
  const defaultView =
    path === "/dashboard/monitoring"
      ? "alerts"
      : ["/dashboard/prospects", "/dashboard/opportunities"].includes(path)
        ? "pipeline"
        : "discover";
  const viewParam = searchParams.get("view");
  const section: Section =
    viewParam === "import"
      ? "import"
      : (sections.find((s) => s.key === viewParam)?.key ?? defaultView);
  function setSection(next: Section, filter?: string) {
    if (section === next && !filter && !searchParams.has("filter")) return;
    const query = new URLSearchParams({ view: next });
    if (filter) query.set("filter", filter);
    window.history.pushState(null, "", "?" + query);
  }
  const [savedPage, setSavedPage] = useState(1);
  const searchPanel = useRef<HTMLElement>(null);
  const resultsPanel = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<SearchDraft>(() => ({
    industry: data.preferences.industries?.[0] ?? "",
    city: data.preferences.cities?.[0] ?? "",
    country: countryCode(data.preferences.countries?.[0]),
    radiusKm: DEFAULT_DISCOVERY_RADIUS_KM,
    seed: "",
    preset: "",
    region: "",
  }));
  const updateDraft = (changes: Partial<SearchDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));
  const [filter, setFilter] = useState<Filter>("all");
  const [name, setName] = useState("");
  const [researchFilters, setResearchFilters] =
    useState<ResearchFilters>(emptyResearchFilters);
  const searchTask = useDiscoverySearch();
  const { result } = searchTask;
  const response = result?.local.data;
  const params = new URLSearchParams({ page: String(savedPage) });
  response?.results.forEach((item) => params.append("id", item.id));
  const hub = useResource<DiscoveryHub>(
    "/api/workspace/discovery-hub?" + params,
    0,
    data,
  );
  const watchTask = useTask();
  const refreshing = reload;
  const stored = hub.data;
  const saved = new Map<string, DiscoveryHub["membership"][string]>(
    (stored?.saved ?? []).map((item) => [item.id, item]),
  );
  // Membership also contains the current prospect URL when a listing is incomplete.
  for (const [id, entry] of Object.entries(stored?.membership ?? {}))
    saved.set(id, entry);
  const profiles = new Map(data.prospects.map((p) => [p.id, p]));
  function presenceOf(item: Opportunity) {
    const entry = saved.get(item.id);
    return leadPresence(
      item,
      entry,
      profiles.get(entry?.prospectId ?? "")?.url,
    );
  }
  const ids = (response?.results || [])
    .map((r) => saved.get(r.id)?.prospectId)
    .filter(Boolean);
  const known = useResource<Record<string, ProspectSignals>>(
    ids.length ? "/api/prospect-intelligence?ids=" + ids.join(",") : "",
  );
  function changeFilter(key: keyof ResearchFilters, value: string) {
    setResearchFilters((current) => ({ ...current, [key]: value }));
    updateDraft({ preset: "" });
  }
  function clearFilters() {
    setName("");
    setChannel("");
    setFilter("all");
    setResearchFilters(emptyResearchFilters);
    updateDraft({ preset: "" });
  }
  function runSearch() {
    const { industry, city, region, country, radiusKm, seed, preset } = draft;
    const query = {
      industry: industry.trim(),
      city:
        region.trim() && !city.includes(",")
          ? city.trim() + ", " + region.trim()
          : city.trim(),
      country,
      radiusKm,
      language: draft.language,
    };
    const service = discoveryPresets.find((item) => item.name === preset);
    setName("");
    setChannel("");
    setSelected([]);
    setFilter("all");
    setView("all");
    setResearchFilters({ ...emptyResearchFilters, ...service?.filters });
    void searchTask.start(
      query,
      draft,
      sources,
      stored?.wins.find((win) => win.id === seed),
    );
  }
  const activeSearch = result?.search;
  useEffect(() => {
    if (activeSearch) {
      resultsPanel.current?.focus({ preventScroll: true });
      resultsPanel.current?.scrollIntoView({ block: "start" });
    }
  }, [activeSearch]);
  function editSearch() {
    searchPanel.current?.focus({ preventScroll: true });
    searchPanel.current?.scrollIntoView({ block: "start" });
  }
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
    setDraft({
      industry: market.industry,
      city: market.city,
      language: market.language,
      country: market.country,
      radiusKm: market.radiusKm,
      seed: "",
      preset: "",
      region: "",
    });
    searchTask.clear();
    setSection("discover");
  };
  function contactsFor(item: Opportunity) {
    const entry = saved.get(item.id);
    const presence = presenceOf(item);
    const storedContacts =
      entry?.prospectId && !presence.changed
        ? stored?.contacts?.[entry.prospectId]
        : undefined;
    const fresh =
      item.googleMaps?.addedWebsite && presence.website !== item.url
        ? []
        : (item.contacts ?? []);
    return [
      ...new Map(
        [...(storedContacts ?? []), ...fresh].map((c) => [
          c.kind + "/" + c.value,
          c,
        ]),
      ).values(),
    ].sort((a, b) => Number(directContact(b)) - Number(directContact(a)));
  }
  const evidence = (leads: SourceLead[], related = false) => (
    <SourceEvidence
      leads={leads}
      related={related}
      savedAds={result?.savedAds}
      onBuyer={(buyer) => {
        searchTask.updateBuyer(buyer);
        if (buyer.prospectId) reload();
      }}
      onAd={(id, pid) => {
        searchTask.saveAd(id, pid);
      }}
    />
  );
  const cards = (items: Opportunity[], selectable = false) => (
    <>
      <div className="dc-cards">
        {items.map((item) => (
          <OpportunityCard
            key={item.id + "@" + item.checkedAt}
            item={item}
            related={
              selectable && grouped.related.has(item.id)
                ? evidence(grouped.related.get(item.id)!, true)
                : undefined
            }
            suggestedWebsite={
              selectable ? response?.websiteSuggestions?.[item.id] : undefined
            }
            saved={saved.get(item.id)}
            presence={presenceOf(item)}
            canSave={!!stored?.storageReady && !bulk.busy}
            contacts={contactsFor(item)}
            prior={known.data?.[saved.get(item.id)?.prospectId ?? ""]}
            selected={selected.includes(item.id)}
            onSelect={
              selectable && stored?.storageReady && !bulk.busy
                ? (checked) =>
                    setSelected((current) =>
                      checked
                        ? [...current, item.id]
                        : current.filter((id) => id !== item.id),
                    )
                : undefined
            }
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
  const rows = response?.results ?? [];
  const maps = response?.maps;
  const showLocal = view === "all" || view === "local";
  const matching = rows.filter(
    (item) =>
      item.name.toLowerCase().includes(name.trim().toLowerCase()) &&
      (!channel ||
        contactsFor(item).some((c) =>
          channel === "direct"
            ? directContact(c)
            : contactChannel(c) === channel,
        )) &&
      matchesResearchFilters(
        item,
        researchFilters,
        known.data?.[saved.get(item.id)?.prospectId ?? ""],
      ),
  );
  const visible =
    filter === "all"
      ? matching
      : matching.filter((item) => presenceOf(item).status === filter);
  const grouped = groupDiscovery(
    view === "all" ? rows : [],
    result?.buyers?.data?.results ?? [],
    result?.ads?.data?.results ?? [],
    (item) => presenceOf(item).website,
    result?.seed,
  );
  const extraLeads =
    view === "all"
      ? [
          ...grouped.separate,
          ...rows
            .filter((row) => !visible.includes(row))
            .flatMap((row) => grouped.related.get(row.id) ?? []),
        ]
      : grouped.separate.filter((lead) => lead.source === view);
  if (order === "priority" && grouped.related.size)
    visible.sort(
      (a, b) =>
        Number(grouped.related.has(b.id)) - Number(grouped.related.has(a.id)),
    );
  if (order === "name") visible.sort((a, b) => a.name.localeCompare(b.name));
  if (order === "contact")
    visible.sort(
      (a, b) =>
        Number(contactsFor(b).some(directContact)) -
        Number(contactsFor(a).some(directContact)),
    );
  const picked = visible.filter((item) => selected.includes(item.id));
  const saveSelection = (review: boolean) =>
    bulk.run(async () => {
      const prospects = new Map<string, string>();
      let savedCount = 0;
      let skipped = 0;
      setDone(0);
      try {
        for (const item of picked) {
          const known = saved.get(item.id);
          const presence = presenceOf(item);
          const updateContacts =
            item.googleMaps &&
            item.contacts?.length &&
            item.url === presence.website;
          const pid =
            known?.prospectId && !presence.changed && !updateContacts
              ? known.prospectId
              : (
                  await action<{ prospectId: string | null }>(
                    "save-opportunity",
                    { opportunity: item },
                  )
                ).prospectId;
          setDone(++savedCount);
          if (pid && presence.website && !prospects.has(pid)) {
            prospects.set(pid, item.name);
            if (
              !review &&
              !known?.prospectId &&
              !item.contacts?.some((c) => c.kind === "email")
            ) {
              const outcome = await research.check(pid);
              if (outcome.startsWith("Contact check skipped")) skipped++;
            }
          }
        }
        setSelected([]);
        if (review && prospects.size)
          router.push(
            "/dashboard/batches?" +
              new URLSearchParams(
                [...prospects].flatMap(([id, name]) => [
                  ["prospect", id],
                  ["name", name],
                ]),
              ),
          );
        return (
          savedCount +
          " saved to your shortlist." +
          (skipped
            ? " " + skipped + " contact checks skipped. See Contacts to retry."
            : "")
        );
      } catch (error) {
        throw new Error(
          savedCount +
            " of " +
            picked.length +
            " saved. " +
            (error instanceof Error ? error.message : "Try again."),
        );
      } finally {
        refreshing();
      }
    });
  const activeFilters = researchFields.filter(([key]) => researchFilters[key]);
  const currentRadius = result?.search.radiusKm;
  const nextRadius =
    currentRadius != null
      ? DISCOVERY_RADII_KM.find((km) => km > currentRadius)
      : undefined;
  return (
    <>
      <Heading
        title="Leads"
        description="Find businesses, review opportunities and follow up on pitches."
      >
        <div className="wk-inline ld-actions">
          {section !== "pipeline" && <ContactPreference />}
          {!!data.dueFollowUps?.length && (
            <button
              type="button"
              className="wk-text-link"
              onClick={() => setSection("pipeline", "due")}
            >
              <Bell size={15} /> Follow-ups due
            </button>
          )}
          <button
            className="wk-secondary"
            aria-pressed={section === "import"}
            onClick={() =>
              setSection(section === "import" ? "discover" : "import")
            }
          >
            <Upload size={15} /> Import
          </button>
        </div>
      </Heading>
      <nav className="wk-tabs dc-nav" aria-label="Lead views">
        {sections.map(({ key, title, compact, icon: Icon }) => {
          const count =
            key === "saved"
              ? stored?.savedTotal
              : key === "pipeline"
                ? data.metrics?.prospects
                : 0;
          return (
            <button
              key={key}
              type="button"
              aria-label={title}
              aria-pressed={section === key}
              onClick={() => setSection(key)}
            >
              <Icon size={16} aria-hidden="true" />
              <span className="dc-tab-name">{title}</span>
              <span className="dc-tab-short">{compact}</span>
              {!!count && (
                <span className="dc-count" aria-hidden="true">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {section === "pipeline" && (
        <Prospects
          key={searchParams.get("filter") || "all"}
          initialFilter={
            searchParams.get("filter") ||
            (path === "/dashboard/opportunities" ? "scored" : "all")
          }
          onDiscover={() => setSection("discover")}
        />
      )}
      {section === "discover" && (
        <>
          <section
            className="wk-panel dc-finder-panel"
            ref={searchPanel}
            tabIndex={-1}
            aria-label="Business search"
          >
            <DiscoverySearch
              draft={draft}
              sources={sources}
              adsConfigured={adsConfigured}
              setSources={setEnabled}
              mapsLimit={data.workspace.plan === "free" ? 0 : mapsLimit}
              wins={stored?.wins ?? []}
              update={updateDraft}
              busy={searchTask.busy}
              onSearch={runSearch}
            />
            {paid && (
              <div className="ld-specialists">
                <span>Advanced searches</span>
                <LeadLink className="wk-text-link" href="/dashboard/radar">
                  <Telescope size={15} /> Buyer requests
                </LeadLink>
                <LeadLink className="wk-text-link" href="/dashboard/ads">
                  <Megaphone size={15} /> Advertisers
                </LeadLink>
              </div>
            )}
          </section>
          {result && (
            <section
              className="wk-panel dc-results"
              ref={resultsPanel}
              tabIndex={-1}
              aria-labelledby="dc-results-heading"
            >
              <header>
                <h2 id="dc-results-heading">
                  {result.search.industry} in {result.search.city}
                </h2>
                <button
                  type="button"
                  className="wk-text-link"
                  onClick={editSearch}
                >
                  Edit search
                </button>
              </header>
              <SourceSummary
                run={result}
                view={view}
                choose={setView}
                counts={grouped.counts}
              />
              {evidence(extraLeads)}
              {showLocal && response && (
                <>
                  {(result.buyers || result.ads) && (
                    <h3 className="dc-local-title">Local businesses</h3>
                  )}
                  <div className="dc-results-toolbar">
                    <p role="status">
                      {rows.length}{" "}
                      {rows.length === 1 ? "business" : "businesses"}{" "}
                      {result.search.radiusKm === null
                        ? "found in the selected city · No radius"
                        : "found within " + result.search.radiusKm + " km"}
                      {response.marketLabel && " · " + response.marketLabel} ·
                      Checked {dateLabel(response.checkedAt)}
                      {response.coverage && (
                        <small className="dc-coverage">
                          {response.coverage}
                        </small>
                      )}
                      {rows.length > 0 && (
                        <small className="dc-coverage">
                          {maps ? (
                            <>
                              {maps.failed === maps.attempted
                                ? "Google Maps checks unavailable"
                                : `Google Maps matched ${maps.matched} of ${maps.attempted - maps.failed} checked`}
                              {maps.failed > 0 &&
                                maps.failed < maps.attempted &&
                                " · " + maps.failed + " unavailable"}
                              {maps.attempted < rows.length &&
                                " · " +
                                  (rows.length - maps.attempted) +
                                  " unchecked"}
                            </>
                          ) : (
                            "Google Maps auto-check is off for this workspace."
                          )}
                        </small>
                      )}
                    </p>
                    {stored?.storageReady &&
                      data.workspace.plan !== "free" &&
                      (result.search.radiusKm === null ? (
                        <small className="wk-note">
                          Choose a distance to enable weekly watches.
                        </small>
                      ) : watch ? (
                        <button
                          className="wk-secondary"
                          onClick={() => setSection("alerts")}
                        >
                          <Bell size={14} />
                          Watching market
                        </button>
                      ) : (
                        <div className="dc-watch">
                          <button
                            className="wk-secondary"
                            disabled={watchTask.busy}
                            onClick={() =>
                              watchTask.run(async () => {
                                await action("watch-market", {
                                  ...result.search,
                                  baseline: result.draft.seed
                                    ? []
                                    : response.results,
                                });
                                hub.reload();
                                return "Weekly market watch saved.";
                              })
                            }
                          >
                            <Bell size={14} />
                            Watch this market
                          </button>
                          <small>Uses one search per week.</small>
                        </div>
                      ))}
                  </div>
                  {result.search.radiusKm !== null && watchTask.feedback}
                  {rows.length > 0 && (
                    <>
                      <div
                        className="dc-filters"
                        role="group"
                        aria-label="Filter by web presence"
                      >
                        {(Object.keys(filters) as Filter[]).map((key) => (
                          <button
                            key={key}
                            aria-describedby={"dc-count-" + key}
                            aria-pressed={filter === key}
                            onClick={() => setFilter(key)}
                          >
                            {filters[key]}
                            <span
                              className="dc-count"
                              id={"dc-count-" + key}
                              aria-hidden="true"
                            >
                              {key === "all"
                                ? matching.length
                                : matching.filter(
                                    (item) => presenceOf(item).status === key,
                                  ).length}
                            </span>
                          </button>
                        ))}
                      </div>
                      <div className="dc-tools">
                        <div className="dc-input">
                          <Search size={16} aria-hidden="true" />
                          <input
                            type="search"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            aria-label="Filter results by name"
                            placeholder="Filter by business name"
                          />
                        </div>
                        <select
                          aria-label="Filter by contact"
                          value={channel}
                          onChange={(e) => setChannel(e.target.value)}
                        >
                          <option value="">Any contact status</option>
                          <option value="direct">
                            Has phone, email or WhatsApp
                          </option>
                          <option value="phone">Phone</option>
                          <option value="email">Business email</option>
                          <option value="whatsapp">WhatsApp</option>
                          <option value="contact_page">Contact page</option>
                        </select>
                        <select
                          aria-label="Sort businesses"
                          value={order}
                          onChange={(e) => setOrder(e.target.value)}
                        >
                          <option value="priority">Priority first</option>
                          <option value="contact">Direct contacts first</option>
                          <option value="name">Business name</option>
                        </select>
                        <span className="wk-note" role="status">
                          Showing {visible.length} of {rows.length}
                        </span>
                        {(filter !== "all" ||
                          !!name ||
                          !!channel ||
                          activeFilters.length > 0) && (
                          <button
                            type="button"
                            className="wk-text-link"
                            onClick={clearFilters}
                          >
                            Clear all filters
                          </button>
                        )}
                      </div>
                      <details className="dc-research">
                        <summary className="dc-disclosure">
                          <SlidersHorizontal size={15} aria-hidden="true" />
                          Research filters
                          {activeFilters.length > 0 && (
                            <span className="dc-count">
                              {activeFilters.length}
                            </span>
                          )}
                          <ChevronDown size={15} aria-hidden="true" />
                        </summary>
                        <p className="wk-note">
                          These filters use checked homepages and past audits.
                          They hide listings with missing data.
                        </p>
                        <div className="dc-options">
                          {researchFields.map(([key, label, options]) => (
                            <Field key={key} label={label}>
                              <select
                                value={researchFilters[key]}
                                onChange={(e) =>
                                  changeFilter(key, e.target.value)
                                }
                              >
                                <option value="">Any</option>
                                {options.map((option) => (
                                  <option key={option} value={option}>
                                    {optionLabel(option)}
                                  </option>
                                ))}
                              </select>
                            </Field>
                          ))}
                        </div>
                      </details>
                      {activeFilters.length > 0 && (
                        <p className="wk-note dc-applied">
                          {activeFilters
                            .map(
                              ([key, label]) =>
                                label +
                                " · " +
                                optionLabel(researchFilters[key]),
                            )
                            .join(" / ")}
                        </p>
                      )}
                      {showStorage()}
                      {stored?.storageReady && visible.length > 0 && (
                        <div className="dc-bulk">
                          <label className="wk-check">
                            <input
                              type="checkbox"
                              disabled={bulk.busy}
                              checked={picked.length === visible.length}
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? visible.map((row) => row.id)
                                    : [],
                                )
                              }
                            />
                            Select all shown ({visible.length})
                          </label>
                          {picked.length > 0 ? (
                            <>
                              <button
                                className="wk-secondary"
                                disabled={bulk.busy}
                                onClick={() => saveSelection(false)}
                              >
                                Save selected ({picked.length})
                              </button>
                              {data.workspace.plan === "agency" &&
                                picked.every(
                                  (item) => presenceOf(item).website,
                                ) && (
                                  <button
                                    className="wk-primary"
                                    disabled={bulk.busy}
                                    onClick={() => saveSelection(true)}
                                  >
                                    Save & review bulk pitches
                                  </button>
                                )}
                            </>
                          ) : (
                            <small>
                              {
                                visible.filter((item) =>
                                  contactsFor(item).some(directContact),
                                ).length
                              }{" "}
                              with direct contacts · Published details don’t
                              imply consent.
                            </small>
                          )}
                          {bulk.busy && (
                            <small role="status">
                              Saving leads · {done} of {picked.length}
                            </small>
                          )}
                          {bulk.feedback}
                        </div>
                      )}
                    </>
                  )}
                  {visible.length ? (
                    cards(visible, true)
                  ) : rows.length ? (
                    <Empty title="No matches for these filters">
                      <button className="wk-text-link" onClick={clearFilters}>
                        Show all {rows.length}{" "}
                        {rows.length === 1 ? "business" : "businesses"}
                      </button>
                    </Empty>
                  ) : (
                    <Empty
                      title={
                        extraLeads.length
                          ? "No local listings found"
                          : "No listings found for this search"
                      }
                    >
                      Try a nearby city or a broader business type. Directory
                      coverage varies by market.
                      {nextRadius && (
                        <button
                          type="button"
                          className="wk-text-link"
                          onClick={() => {
                            updateDraft({
                              ...result.draft,
                              radiusKm: nextRadius,
                            });
                            editSearch();
                          }}
                        >
                          Set search radius to {nextRadius} km
                        </button>
                      )}
                    </Empty>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
      {section === "saved" &&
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
      {section === "alerts" &&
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
      {section === "alerts" && <Monitoring embedded />}
      {section === "inbound" && <DiscoveryInbound />}
      {section === "import" && <ProspectImport />}
    </>
  );
}

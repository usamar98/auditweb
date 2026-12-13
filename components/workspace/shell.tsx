"use client";
import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  ChevronDown,
  CreditCard,
  FileChartColumnIncreasing,
  FileText,
  Gauge,
  LayoutDashboard,
  LayoutTemplate,
  ListFilter,
  LogOut,
  Menu,
  Moon,
  Palette,
  Radar,
  Telescope,
  ContactRound,
  Megaphone,
  Layers,
  Columns3,
  Film,
  PanelsTopLeft,
  Plug,
  Search,
  Settings2,
  Sprout,
  Sun,
  Users,
  X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { authClient } from "./client";
import { accessLabel } from "./offer-selection";
import { useResource, useTask, Loading } from "./ui";
import type { Workspace, State } from "./types";

const listenTheme = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
const readTheme = () =>
  localStorage.getItem("pitchaudit-workspace-theme") === "dark";
const Context = createContext<{ data: State; reload: () => void } | null>(null);
export function useWorkspace() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("Workspace unavailable");
  return ctx;
}
const groups = [
  [["Dashboard", "", LayoutDashboard]],
  [
    ["Discover", "discover", Radar],
    ["Active Buyer Radar", "radar", Telescope],
    ["Ad opportunities", "ads", Megaphone],
  ],
  [
    ["Pipeline", "prospects", Users],
    ["Scored opportunities", "opportunities", Gauge],
    ["Research & contacts", "research", ContactRound],
    ["Monitoring", "monitoring", Activity],
  ],
  [
    ["Pitch Studio", "proposals", FileText],
    ["Website audits", "audits", FileChartColumnIncreasing],
    ["Competitor gaps", "competitors", Columns3],
    ["Redesigns", "redesigns", LayoutTemplate],
    ["Video pitches", "videos", Film],
    ["Outreach studio", "outreach", PanelsTopLeft],
    ["Bulk packages", "batches", Layers],
  ],
  [["Analytics", "analytics", BarChart3]],
  [
    ["Settings", "settings", Settings2],
    ["Branding", "branding", Palette],
    ["Integrations", "integrations", Plug],
    ["Billing", "billing", CreditCard],
  ],
] as const;

export function WorkspaceShell({
  workspace,
  children,
}: {
  workspace: Workspace;
  children: React.ReactNode;
}) {
  const path = usePathname(),
    router = useRouter();
  const [open, setOpen] = useState(false),
    dark = useSyncExternalStore(listenTheme, readTheme, () => false);
  const [account, setAccount] = useState(false);
  const [pages, setPages] = useState<Record<string, number>>({});
  const page = pages[path] || 1;
  const view = useResource<State>("/api/workspace?page=" + page);
  const preferences = view.data?.preferences ?? workspace.preferences;
  const listKey = (
    {
      "/dashboard/opportunities": "prospects",
      "/dashboard/prospects": "prospects",
      "/dashboard/batches": "prospects",
      "/dashboard/ads": "prospects",
      "/dashboard/videos": "audits",
      "/dashboard/outreach": "audits",
      "/dashboard/audits": "audits",
      "/dashboard/proposals": "proposals",
      "/dashboard/redesigns": "redesigns",
    } as Record<string, "prospects" | "audits" | "proposals" | "redesigns">
  )[path];
  const task = useTask();
  const active = (slug: string) =>
    slug ? path.startsWith("/dashboard/" + slug) : path === "/dashboard";
  return (
    <div className={"wk-shell" + (dark ? " wk-dark" : "")}>
      {open && (
        <button
          aria-label="Close navigation"
          className="wk-backdrop"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={"wk-sidebar" + (open ? " open" : "")}>
        <div className="wk-sidebar-brand">
          <Link href="/" aria-label="SiteToPitch homepage">
            <Brand />
          </Link>
          <button
            className="wk-mobile wk-icon"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <Link
          href="/dashboard/settings"
          className="wk-space-id"
          title="Workspace settings"
          onClick={() => setOpen(false)}
        >
          <span>
            <BriefcaseBusiness size={17} />
          </span>
          <div>
            <strong>{view.data?.workspace.name || workspace.name}</strong>
            <small>
              {preferences?.workspaceType === "solo"
                ? "Solo workspace"
                : "Agency workspace"}
            </small>
          </div>
        </Link>
        <nav aria-label="Workspace">
          {groups.map((group) => {
            const [name, slug, Icon] = group[0];
            const current = group.some(([, key]) => active(key));
            return (
              <div key={name} className="wk-nav-group" data-active={current}>
                <Link
                  href={slug ? "/dashboard/" + slug : "/dashboard"}
                  aria-current={active(slug) ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <Icon size={17} aria-hidden="true" />
                  {name}
                </Link>
                {current && group.length > 1 && (
                  <div className="wk-nav-sub">
                    {group.slice(1).map(([label, key, Child]) => (
                      <Link
                        key={key}
                        href={"/dashboard/" + key}
                        aria-current={active(key) ? "page" : undefined}
                        onClick={() => setOpen(false)}
                      >
                        <Child size={15} aria-hidden="true" />
                        {label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <Link href="/dashboard/billing" className="wk-plan-link">
          <Sprout size={16} />
          {view.data
            ? accessLabel(view.data.workspace.plan, view.data.billing)
            : "Billing"}
          <ArrowUpRight size={14} />
        </Link>
      </aside>
      <main className="wk-main">
        <header className="wk-top">
          <button
            className="wk-mobile wk-icon"
            aria-label="Open navigation"
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>
          <span>
            Workspace <b>/</b>{" "}
            {groups.flat().find(([, slug]) => active(slug))?.[0]}
          </span>
          <div>
            <Link
              href="/dashboard/prospects"
              className="wk-icon"
              aria-label="Search prospects"
            >
              <Search size={17} />
            </Link>
            <button
              className="wk-icon"
              aria-label={dark ? "Use light theme" : "Use dark theme"}
              onClick={() => {
                localStorage.setItem(
                  "pitchaudit-workspace-theme",
                  dark ? "light" : "dark",
                );
                window.dispatchEvent(new Event("storage"));
              }}
            >
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              aria-label="Account menu"
              aria-expanded={account}
              className="wk-profile"
              onClick={() => setAccount(!account)}
            >
              <span>{workspace.email.slice(0, 1).toUpperCase()}</span>
              <ChevronDown size={13} />
            </button>
          </div>
          {account && (
            <div className="wk-account">
              <strong>{workspace.email}</strong>
              <Link
                href="/dashboard/settings"
                onClick={() => setAccount(false)}
              >
                <ListFilter size={15} />
                Account settings
              </Link>
              <button
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    const { error } = await authClient().auth.signOut();
                    if (error) throw error;
                    router.replace("/login");
                    router.refresh();
                  })
                }
              >
                <LogOut size={15} />
                Sign out
              </button>
              {task.feedback}
            </div>
          )}
        </header>
        <div className="wk-content">
          {view.data ? (
            <Context.Provider value={{ data: view.data, reload: view.reload }}>
              {children}
              {listKey && (page > 1 || view.data[listKey].length === 100) && (
                <div className="wk-inline">
                  <button
                    className="wk-secondary"
                    disabled={page === 1}
                    onClick={() =>
                      setPages((s) => ({ ...s, [path]: page - 1 }))
                    }
                  >
                    Previous page
                  </button>
                  <small>Page {page}</small>
                  <button
                    className="wk-secondary"
                    disabled={view.data[listKey].length < 100}
                    onClick={() =>
                      setPages((s) => ({ ...s, [path]: page + 1 }))
                    }
                  >
                    Next page
                  </button>
                </div>
              )}
            </Context.Provider>
          ) : (
            <Loading error={view.error} retry={view.reload} />
          )}
        </div>
      </main>
    </div>
  );
}

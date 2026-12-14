"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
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
  ChevronRight,
  CornerDownLeft,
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
import type { Workspace, State, Prospect } from "./types";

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
  [
    ["Dashboard", "", LayoutDashboard],
    ["Analytics", "analytics", BarChart3],
  ],
  [
    ["Leads", "leads", Users],
    ["Discover", "discover", Radar],
    ["Active Buyer Radar", "radar", Telescope],
    ["Ad opportunities", "ads", Megaphone],
    ["Pipeline", "prospects", Users],
    ["Scored opportunities", "opportunities", Gauge],
    ["Research & contacts", "research", ContactRound],
    ["Monitoring", "monitoring", Activity],
    ["Competitor gaps", "competitors", Columns3],
  ],
  [
    ["Pitch Studio", "proposals", FileText],
    ["Website audits", "audits", FileChartColumnIncreasing],
    ["Redesigns", "redesigns", LayoutTemplate],
    ["Video pitches", "videos", Film],
    ["Outreach studio", "outreach", PanelsTopLeft],
    ["Bulk packages", "batches", Layers],
  ],
  [
    ["Settings", "settings", Settings2],
    ["Branding", "branding", Palette],
    ["Integrations", "integrations", Plug],
    ["Billing", "billing", CreditCard],
  ],
] as const;

const destinations = groups.flat().map(([name, slug, icon]) => ({
  name,
  icon,
  href: slug ? "/dashboard/" + slug : "/dashboard",
}));

function WorkspaceSearch({ prospects }: { prospects: Prospect[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(false);
  function show() {
    setVisible(true);
    dialog.current?.showModal();
  }
  const term = query.trim().toLowerCase();
  const pages = destinations.filter((p) => p.name.toLowerCase().includes(term));
  const matches = visible
    ? prospects
        .filter((p) =>
          [p.name, p.url, p.industry, p.location].some((v) =>
            v?.toLowerCase().includes(term),
          ),
        )
        .slice(0, 6)
    : [];

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k")
        return;
      if (
        document.querySelector("dialog[open]") ||
        dialog.current?.closest("[inert]")
      )
        return;
      event.preventDefault();
      show();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <>
      <button
        className="wk-quick"
        aria-label="Search workspace"
        aria-haspopup="dialog"
        onClick={show}
      >
        <Search size={17} />
        <span>Search workspace</span>
        <kbd>Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="wk-lookup"
        aria-label="Search workspace"
        onClose={() => {
          setVisible(false);
          setQuery("");
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const results = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "input, .wk-lookup-list a",
            ),
          );
          const index = results.indexOf(e.target as HTMLElement);
          if (index < 0) return;
          if (e.key === "Enter" && index === 0) {
            e.preventDefault();
            results[1]?.click();
            return;
          }
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          const next =
            (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
            results.length;
          results[next].focus();
        }}
      >
        <div>
          <header>
            <Search size={20} />
            <input
              autoFocus
              type="text"
              placeholder="Find a page or prospect…"
              aria-label="Find a page or prospect"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              className="wk-icon"
              aria-label="Close search"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </header>
          {visible && (
            <div
              className="wk-lookup-list"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("a"))
                  dialog.current?.close();
              }}
            >
              {!!matches.length && <h2>Prospects on this page</h2>}
              {matches.map((p) => (
                <Link
                  key={p.id}
                  href={
                    "/dashboard/leads?view=pipeline&prospect=" +
                    encodeURIComponent(p.id)
                  }
                >
                  <BriefcaseBusiness size={17} />
                  {p.name}
                  <CornerDownLeft size={14} />
                </Link>
              ))}
              {!!pages.length && <h2>Workspace pages</h2>}
              {pages.map(({ href, name, icon: Icon }) => (
                <Link key={href} href={href}>
                  <Icon size={17} />
                  {name}
                  <CornerDownLeft size={14} />
                </Link>
              ))}
              {!matches.length && !pages.length && (
                <p>
                  No matches on this page. Try another name or open the
                  pipeline.
                </p>
              )}
            </div>
          )}
          <footer>
            <span>↑ ↓ Navigate · Enter to open · Esc to close</span>
            <Link
              className="wk-text-link"
              href="/dashboard/leads?view=pipeline"
              onClick={() => dialog.current?.close()}
            >
              All prospects <ArrowUpRight size={14} />
            </Link>
          </footer>
        </div>
      </dialog>
    </>
  );
}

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
  const toggle = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const profile = useRef<HTMLButtonElement>(null);
  const dropdown = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open && !account) return;
    const opener = toggle.current;
    if (open)
      sidebar.current?.querySelector<HTMLButtonElement>(".wk-mobile")?.focus();
    function close(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (account) profile.current?.focus();
      setAccount(false);
      setOpen(false);
    }
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (
        !profile.current?.contains(target) &&
        !dropdown.current?.contains(target)
      )
        setAccount(false);
    }
    function resize() {
      if (window.innerWidth > 760) setOpen(false);
    }
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", resize);
      if (open) opener?.focus();
    };
  }, [open, account]);
  const [pages, setPages] = useState<Record<string, number>>({});
  const page = pages[path] || 1;
  const view = useResource<State>("/api/workspace?page=" + page);
  const preferences = view.data?.preferences ?? workspace.preferences;
  const listKey = (
    {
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
  const section = groups.find((group) =>
    group.some(([, slug]) => active(slug)),
  );
  return (
    <div className={"wk-shell" + (dark ? " wk-dark" : "")}>
      {open && (
        <button
          tabIndex={-1}
          aria-hidden="true"
          className="wk-backdrop"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        ref={sidebar}
        id="wk-nav"
        className={"wk-sidebar" + (open ? " open" : "")}
      >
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
          <div className="wk-nav-label">Workspace</div>
          {groups.map((group) => {
            const [name, slug, Icon] = group[0];
            const current = group.some(([, key]) => active(key));
            return (
              <div key={name} className="wk-nav-group" data-active={current}>
                <Link
                  href={slug ? "/dashboard/" + slug : "/dashboard"}
                  aria-current={current ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <Icon size={18} aria-hidden="true" />
                  {name}
                </Link>
              </div>
            );
          })}
        </nav>
        <Link
          href="/dashboard/billing"
          className="wk-plan-link"
          onClick={() => setOpen(false)}
        >
          <Sprout size={16} />
          {view.data ? (
            <span>
              {accessLabel(view.data.workspace.plan, view.data.billing)}
              <small>
                {Math.max(
                  0,
                  (view.data.credits?.allowance ?? 0) +
                    (view.data.credits?.extra ?? 0),
                )}{" "}
                credits available
              </small>
            </span>
          ) : (
            "Billing"
          )}
          <ArrowUpRight size={14} />
        </Link>
      </aside>
      <main className="wk-main" inert={open}>
        <header className="wk-top">
          <button
            className="wk-mobile wk-icon"
            ref={toggle}
            aria-expanded={open}
            aria-controls="wk-nav"
            aria-label="Open navigation"
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>
          <Link
            className="wk-mobile wk-mobile-brand"
            href="/"
            aria-label="SiteToPitch home"
          >
            <Brand />
          </Link>
          <span className="wk-crumb">
            <Link href="/dashboard">Workspace</Link>
            <ChevronRight size={14} />
            <strong>
              {groups.flat().find(([, slug]) => active(slug))?.[0]}
            </strong>
          </span>
          <div>
            <WorkspaceSearch prospects={view.data?.prospects ?? []} />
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
              ref={profile}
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
            <div ref={dropdown} className="wk-account">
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
              {section && section[0][1] !== "leads" && (
                <nav
                  className="wk-tabs wk-section-nav"
                  aria-label={section[0][0] + " pages"}
                >
                  {section.map(([name, slug, Icon], index) => (
                    <Link
                      key={slug}
                      href={slug ? "/dashboard/" + slug : "/dashboard"}
                      aria-current={active(slug) ? "page" : undefined}
                    >
                      <Icon size={15} aria-hidden="true" />
                      {index
                        ? name
                        : slug === "proposals"
                          ? "Proposals"
                          : slug === "settings"
                            ? "General"
                            : "Overview"}
                    </Link>
                  ))}
                </nav>
              )}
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

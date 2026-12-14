"use client";

import {
  Activity,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, ExternalLink, X } from "lucide-react";
import { LeadNavigation, LeadPreview } from "./lead-navigation";
import { useWorkspace } from "./shell";
import { Loading } from "./ui";

const loading = () => <Loading />;
const Profile = dynamic(
  () =>
    import("../research/prospect-workspace").then((m) => m.ProspectWorkspace),
  { loading },
);
const Proposal = dynamic(
  () => import("./proposal").then((m) => m.ProposalEditor),
  { loading },
);
const Pending = dynamic(
  () => import("./quick-pitch").then((m) => m.PendingPitches),
  { loading },
);
const NewAudit = dynamic(() => import("./audits").then((m) => m.NewAudit), {
  loading,
});
const Report = dynamic(() => import("./audits").then((m) => m.AuditReport), {
  loading,
});
const Redesign = dynamic(
  () => import("./studio").then((m) => m.RedesignEditor),
  { loading },
);
const Videos = dynamic(
  () => import("./pitch-videos").then((m) => m.PitchVideos),
  { loading },
);
const Batch = dynamic(
  () => import("./bulk-packages").then((m) => m.BulkPackages),
  { loading },
);
const Radar = dynamic(
  () => import("../radar/dashboard").then((m) => m.BuyerRadar),
  { loading },
);
const Ads = dynamic(
  () => import("./ad-opportunities").then((m) => m.AdOpportunities),
  { loading },
);

function destination(href: string) {
  if (!href.startsWith("/dashboard/")) return;
  const { pathname, searchParams, hash } = new URL(href, "http://localhost");
  const [, , page, id, extra] = pathname.split("/");
  if (extra) return;
  if (page === "prospects" && id)
    return {
      title: "Lead details",
      content: <Profile id={id} initialTab={hash.slice(1)} />,
    };
  if (page === "proposals" && id)
    return { title: "Review pitch", content: <Proposal id={id} /> };
  const request = searchParams.get("preparing");
  if (page === "proposals" && request)
    return { title: "Preparing pitch", content: <Pending request={request} /> };
  if (page === "audits" && id === "new")
    return {
      title: "Review audit",
      content: (
        <NewAudit
          initialProspect={searchParams.get("prospect") || ""}
          initialName={searchParams.get("name") || ""}
        />
      ),
    };
  if (page === "audits" && id)
    return { title: "Website audit", content: <Report id={id} /> };
  if (page === "redesigns" && id)
    return { title: "Homepage concept", content: <Redesign id={id} /> };
  if (page === "videos")
    return {
      title: "Video pitch",
      content: <Videos initial={searchParams.get("auditId") || ""} />,
    };
  if (page === "radar")
    return { title: "Active Buyer Radar", content: <Radar /> };
  if (page === "ads") return { title: "Ad opportunities", content: <Ads /> };
  if (page === "batches") {
    const names = searchParams.getAll("name");
    const selected = searchParams
      .getAll("prospect")
      .slice(0, 50)
      .map((id, index) => ({ id, name: names[index] || "Selected business" }));
    return {
      title: "Bulk pitches",
      content: <Batch initialSelection={selected} />,
    };
  }
}

type Panel = NonNullable<ReturnType<typeof destination>> & { href: string };

function Drawer({
  stack,
  close,
  back,
}: {
  stack: Panel[];
  close: () => void;
  back: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = stack[stack.length - 1];
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
    dialog.current
      ?.querySelector<HTMLElement>(".ld-panel-title")
      ?.focus({ preventScroll: true });
  }, [current]);
  return (
    <dialog
      ref={dialog}
      className="ld-drawer"
      aria-labelledby="ld-drawer-label"
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          e.clientX < e.currentTarget.getBoundingClientRect().left
        )
          close();
      }}
    >
      <header className="ld-drawer-bar">
        {stack.length > 1 && (
          <button
            className="wk-icon"
            aria-label="Back to previous step"
            onClick={back}
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <strong id="ld-drawer-label" className="ld-panel-title" tabIndex={-1}>
          {current.title}
        </strong>
        {current.href && (
          <a
            className="wk-icon"
            aria-label="Open in a new tab"
            href={current.href}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} />
          </a>
        )}
        <button
          className="wk-icon"
          aria-label="Close lead panel"
          onClick={close}
        >
          <X size={19} />
        </button>
      </header>
      {stack.map((panel, i) => (
        <Activity
          key={i + panel.href}
          mode={panel === current ? "visible" : "hidden"}
        >
          <div className="ld-drawer-content">{panel.content}</div>
        </Activity>
      ))}
    </dialog>
  );
}

export function LeadWorkspace({
  children,
  initialProspect,
}: {
  children: ReactNode;
  initialProspect?: string;
}) {
  const { reload } = useWorkspace();
  function initialPanels() {
    const href =
      "/dashboard/prospects/" + encodeURIComponent(initialProspect || "");
    const route = destination(href);
    return route ? [{ ...route, href }] : [];
  }
  const [stack, setStack] = useState<Panel[]>(initialPanels);
  const [openedId, setOpenedId] = useState(initialProspect);
  if (openedId !== initialProspect) {
    setOpenedId(initialProspect);
    setStack(initialPanels());
  }
  const preview = useCallback(
    (content: React.ReactElement) =>
      setStack([{ title: "Business details", content, href: "" }]),
    [],
  );
  const open = useCallback((href: string, replace = false) => {
    const route = destination(href);
    if (!route) return false;
    setStack((previous) => {
      const existing = previous.findIndex((p) => p.href === href);
      if (existing >= 0) return previous.slice(0, existing + 1);
      return [
        ...(replace || previous.at(-1)?.href === ""
          ? previous.slice(0, -1)
          : previous),
        { ...route, href },
      ];
    });
    return true;
  }, []);
  function close() {
    setStack([]);
    if (initialProspect) {
      const url = new URL(window.location.href);
      url.searchParams.delete("prospect");
      window.history.replaceState(null, "", url);
    }
    reload();
  }
  return (
    <LeadNavigation.Provider value={open}>
      <LeadPreview.Provider value={preview}>{children}</LeadPreview.Provider>
      {!!stack.length && (
        <Drawer
          stack={stack}
          close={close}
          back={() =>
            stack.length === 1 ? close() : setStack((s) => s.slice(0, -1))
          }
        />
      )}
    </LeadNavigation.Provider>
  );
}

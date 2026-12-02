import { createRoot } from "react-dom/client";
import { WorkspaceShell } from "../../components/workspace/shell";
import DiscoverPage from "../../app/dashboard/discover/page";
import AdOpportunitiesPage from "../../app/dashboard/ads/page";
import AuditPage from "../../app/dashboard/audits/new/page";
import ProspectPage from "../../app/dashboard/prospects/[id]/page";
import {BulkPackages} from "../../components/workspace/bulk-packages";
import "../../app/workspace.css";

const workspace = {
  id: "fixture",
  userId: "agency",
  email: "agency@example.test",
  name: "Fixture agency",
  plan: "agency",
  onboarded: true,
};

async function renderWorkspace() {
  const audit = location.pathname === "/dashboard/audits/new";
  const query = Object.fromEntries(new URLSearchParams(location.search));
  const profile=location.pathname.match(/^\/dashboard\/prospects\/([^/]+)$/);
  const page = location.pathname === "/dashboard/ads" ? <AdOpportunitiesPage /> : location.pathname==="/dashboard/batches" ? <BulkPackages initialSelection={new URLSearchParams(location.search).getAll("prospect").map(id=>({id,name:"Acme"}))}/> : profile ? await ProspectPage({params:Promise.resolve({id:profile[1]})}) : audit ? (
    await AuditPage({ searchParams: Promise.resolve(query) })
  ) : (
    <DiscoverPage />
  );
  createRoot(document.getElementById("root")!).render(
    <WorkspaceShell workspace={workspace}>{page}</WorkspaceShell>,
  );
}
void renderWorkspace();

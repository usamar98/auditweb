import { createRoot } from "react-dom/client";
import { WorkspaceShell } from "../../components/workspace/shell";
import DiscoverPage from "../../app/dashboard/discover/page";
import AuditPage from "../../app/dashboard/audits/new/page";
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
  const page = audit ? (
    await AuditPage({ searchParams: Promise.resolve(query) })
  ) : (
    <DiscoverPage />
  );
  createRoot(document.getElementById("root")!).render(
    <WorkspaceShell workspace={workspace}>{page}</WorkspaceShell>,
  );
}
void renderWorkspace();

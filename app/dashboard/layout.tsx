import { redirect } from "next/navigation";
import { getWorkspace } from "@/lib/server/session";
import { WorkspaceShell } from "@/components/workspace/shell";
import "../workspace.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Workspace | PitchAudit",
  robots: { index: false, follow: false },
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const workspace = await getWorkspace();
  if (!workspace) redirect("/login");
  if (!workspace.onboarded) redirect("/onboarding");
  return <WorkspaceShell workspace={workspace}>{children}</WorkspaceShell>;
}

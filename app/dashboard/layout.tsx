import { redirect } from "next/navigation";
import { headers } from "next/headers";
import {
  offerPath,
  purchaseIntent,
} from "@/components/workspace/offer-selection";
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
  if (!workspace || !workspace.onboarded) {
    const intent = purchaseIntent(
      (await headers()).get("x-pitchaudit-billing-offer"),
    );
    redirect(offerPath(workspace ? "/onboarding" : "/login", intent));
  }
  return <WorkspaceShell workspace={workspace}>{children}</WorkspaceShell>;
}

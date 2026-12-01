import { redirect } from "next/navigation";
import { getWorkspace } from "@/lib/server/session";
import { Onboarding } from "@/components/workspace/manage";
import "../workspace.css";
export const dynamic = "force-dynamic";
export default async function Page() {
  const w = await getWorkspace();
  if (!w) redirect("/login");
  if (w.onboarded) redirect("/dashboard");
  return <Onboarding workspace={w} />;
}

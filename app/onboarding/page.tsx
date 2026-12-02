import { redirect } from "next/navigation";
import { getWorkspace } from "@/lib/server/session";
import { Onboarding } from "@/components/workspace/manage";
import {
  offerPath,
  purchaseIntent,
  type OfferQuery,
} from "@/components/workspace/offer-selection";
import "../workspace.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Set up your workspace",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<OfferQuery>;
}) {
  const q = await searchParams;
  const intent = purchaseIntent(q.offer, q.plan);
  const w = await getWorkspace();
  if (!w) redirect(offerPath("/login", intent));
  if (w.onboarded)
    redirect(intent ? offerPath("/dashboard/billing", intent) : "/dashboard");
  return <Onboarding workspace={w} intent={intent} />;
}

import { AuthPage } from "@/components/workspace/auth";
import {
  offerPath,
  purchaseIntent,
  type OfferQuery,
} from "@/components/workspace/offer-selection";
import { getWorkspace } from "@/lib/server/session";
import { redirect } from "next/navigation";
import "../workspace.css";
export const metadata = {
  title: "register | PitchAudit",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<OfferQuery>;
}) {
  const q = await searchParams;
  const intent = purchaseIntent(q.offer, q.plan);
  if (intent) {
    const w = await getWorkspace();
    if (w)
      redirect(
        offerPath(w.onboarded ? "/dashboard/billing" : "/onboarding", intent),
      );
  }
  return <AuthPage mode="register" intent={intent} />;
}

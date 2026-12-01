import { AuthPage } from "@/components/workspace/auth";
import {
  purchaseIntent,
  type OfferQuery,
} from "@/components/workspace/offer-selection";
import "../workspace.css";
export const metadata = {
  title: "login | PitchAudit",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<OfferQuery & { error?: string }>;
}) {
  const q = await searchParams;
  return (
    <AuthPage
      mode="login"
      callbackError={"error" in q}
      intent={purchaseIntent(q.offer, q.plan)}
    />
  );
}

import { Billing } from "@/components/workspace/billing";
import {
  purchaseIntent,
  type OfferQuery,
} from "@/components/workspace/offer-selection";
import { getActiveOffer } from "@/lib/pricing";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<OfferQuery & { checkout?: string }>;
}) {
  const search = await searchParams;
  return (
    <Billing
      initialOffer={getActiveOffer().id}
      intent={purchaseIntent(search.offer, search.plan)}
      returned={search.checkout === "returned"}
    />
  );
}

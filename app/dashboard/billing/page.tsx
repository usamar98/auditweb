import { Billing } from "@/components/workspace/manage";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; cycle?: string }>;
}) {
  const search = await searchParams;
  return <Billing selectedPlan={search.plan} cycle={search.cycle} />;
}

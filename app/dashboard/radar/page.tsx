import Link from "next/link";
import { getWorkspace } from "@/lib/server/session";
import { BuyerRadar } from "@/components/radar/dashboard";
export default async function Page() {
  const workspace = await getWorkspace();
  if (workspace?.plan === "free")
    return (
      <section className="wk-panel">
        <h1>Active Buyer Radar</h1>
        <p>
          Find source-verified tenders, track deadlines and save matching
          opportunities to your prospect pipeline. Radar is included with paid
          agency access.
        </p>
        <Link href="/dashboard/billing" className="wk-primary">
          See agency access
        </Link>
      </section>
    );
  return <BuyerRadar />;
}

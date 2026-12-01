import { TrackerConfig } from "@/components/tracker-config";
import { HomeHeader, HomeFooter } from "@/components/home/home-shell";
import { HomeContent } from "@/components/home/home-content";
import "./home.css";
import { connection } from "next/server";
import { getActiveOffer, LIFETIME_ENDS_AT } from "@/lib/pricing";
export const metadata = { alternates: { canonical: "/" } };
export default async function Home() {
  await connection();
  // eslint-disable-next-line react-hooks/purity -- This request timestamp is serialized so the countdown hydrates with the same value.
  const startedAt = Date.now();
  const offer = getActiveOffer(startedAt);
  const schema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "PitchAudit",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description:
      "Website opportunity research and proposal creation for agencies.",
    offers: [
      {
        "@type": "Offer",
        name: "Free preview",
        price: "0",
        priceCurrency: "USD",
      },
      {
        "@type": "Offer",
        name: offer.name + " access",
        price: offer.amountCents / 100,
        priceCurrency: "USD",
        url: "/pricing",
        ...(offer.id === "lifetime"
          ? {
              validThrough: new Date(
                Date.parse(LIFETIME_ENDS_AT) - 1000,
              ).toISOString(),
            }
          : {}),
      },
    ],
  };
  return (
    <div className="marketing launch-home">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />
      <HomeHeader />
      <main id="main-home">
        <HomeContent initial={offer.id} startedAt={startedAt} />
      </main>
      <HomeFooter privacy={<TrackerConfig />} />
    </div>
  );
}

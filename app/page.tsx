import { TrackerConfig } from "@/components/tracker-config";
import { Header, Footer } from "@/components/marketing-shell";
import { HomeContent } from "@/components/marketing-content";
import { OfferBanner } from "@/components/offer-cards";
import { getActiveOffer, LIFETIME_ENDS_AT } from "@/lib/pricing";
export const dynamic = "force-dynamic";
export const metadata = { alternates: { canonical: "/" } };
export default function Home() {
  const offer = getActiveOffer();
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
    <div className="marketing studio-home">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />
      <OfferBanner initial={offer.id} />
      <Header />
      <main>
        <HomeContent initial={offer.id} />
      </main>
      <Footer privacy={<TrackerConfig />} />
    </div>
  );
}

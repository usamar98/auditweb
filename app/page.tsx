import { TrackerConfig } from "@/components/tracker-config";
import { Header, Footer } from "@/components/marketing-shell";
import { HomeContent } from "@/components/marketing-content";
export const metadata = { alternates: { canonical: "/" } };
export default function Home() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "PitchAudit",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description:
      "Website opportunity research and proposal creation for agencies.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  return (
    <div className="marketing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
      />
      <Header />
      <main>
        <HomeContent />
      </main>
      <Footer privacy={<TrackerConfig />} />
    </div>
  );
}

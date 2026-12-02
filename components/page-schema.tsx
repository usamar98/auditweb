import { BRAND, siteUrl } from "@/lib/site";
import { homeTitle, homeDescription } from "@/lib/seo";
import { LIFETIME_ENDS_AT_MS, type OFFERS, type OfferId } from "@/lib/pricing";

function JsonLd({ graph }: { graph: Record<string, unknown>[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": graph,
        }).replace(/</g, "\\u003c"),
      }}
    />
  );
}

export function HomeSchema({ offer }: { offer: (typeof OFFERS)[OfferId] }) {
  const url = siteUrl("/");
  const price = offer.amountCents / 100;
  const organization = { "@id": siteUrl("/#organization") };
  const website = { "@id": siteUrl("/#website") };
  const application = { "@id": siteUrl("/#application") };
  return (
    <JsonLd
      graph={[
        {
          ...organization,
          "@type": "Organization",
          name: BRAND,
          url,
          logo: siteUrl("/icon.svg"),
        },
        {
          ...website,
          "@type": "WebSite",
          name: BRAND,
          url,
          inLanguage: "en",
          publisher: organization,
        },
        {
          "@type": "WebPage",
          "@id": siteUrl("/#webpage"),
          url,
          name: homeTitle,
          description: homeDescription,
          isPartOf: website,
          mainEntity: application,
        },
        {
          ...application,
          "@type": "SoftwareApplication",
          name: BRAND,
          description: homeDescription,
          url,
          publisher: organization,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          offers: [
            {
              "@type": "Offer",
              name: "Free workspace",
              price: 0,
              priceCurrency: "USD",
              url: siteUrl("/pricing"),
            },
            {
              "@type": "Offer",
              name: offer.name + " access",
              price,
              priceCurrency: "USD",
              url: siteUrl("/pricing"),
              ...(offer.id === "lifetime"
                ? {
                    validThrough: new Date(
                      LIFETIME_ENDS_AT_MS - 1000,
                    ).toISOString(),
                  }
                : {
                    priceSpecification: {
                      "@type": "UnitPriceSpecification",
                      price,
                      priceCurrency: "USD",
                      referenceQuantity: {
                        "@type": "QuantitativeValue",
                        value: 1,
                        unitCode: "MON",
                      },
                    },
                  }),
            },
          ],
        },
      ]}
    />
  );
}

export function PageSchema({
  path,
  title,
  description,
  type = "WebPage",
  parent,
}: {
  path: string;
  title: string;
  description: string;
  type?: "WebPage" | "CollectionPage" | "ContactPage";
  parent?: { path: string; title: string };
}) {
  const url = siteUrl(path);
  const trail = [
    { title: BRAND, path: "/" },
    ...(parent ? [parent] : []),
    { title, path },
  ];
  const breadcrumb = { "@id": url + "#breadcrumb" };
  return (
    <JsonLd
      graph={[
        {
          "@type": type,
          "@id": url + "#webpage",
          url,
          name: title,
          description,
          inLanguage: "en",
          isPartOf: { "@id": siteUrl("/#website") },
          breadcrumb,
        },
        {
          ...breadcrumb,
          "@type": "BreadcrumbList",
          itemListElement: trail.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.title,
            item: siteUrl(item.path),
          })),
        },
      ]}
    />
  );
}

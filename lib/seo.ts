import type { Metadata } from "next";
import { BRAND, siteUrl } from "./site";

export const homeTitle = "Website Audits and Redesign Proposals for Agencies";
export const homeDescription =
  "Turn a prospect’s website into a client proposal. SiteToPitch helps agencies document audit findings, build an editable redesign concept and share a scoped proposal.";

export function publicMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  const url = siteUrl(path);
  const fullTitle = title.includes(BRAND) ? title : `${title} | ${BRAND}`;
  const image = {
    url: siteUrl("/opengraph-image"),
    width: 1200,
    height: 630,
    alt: "SiteToPitch website audits and redesign proposals for agencies",
  };
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: BRAND,
      title: fullTitle,
      description,
      url,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [image],
    },
  };
}

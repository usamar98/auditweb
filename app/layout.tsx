import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { BRAND, SITE_ORIGIN, isSearchableDeployment } from "@/lib/site";
import { homeDescription, homeTitle } from "@/lib/seo";
import "./globals.css";
import "./marketing-studio.css";
export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  applicationName: BRAND,
  title: {
    default: `${homeTitle} | ${BRAND}`,
    template: `%s | ${BRAND}`,
  },
  description: homeDescription,
  robots: isSearchableDeployment()
    ? { index: true, follow: true, "max-image-preview": "large" }
    : { index: false, follow: false },
  icons: { icon: "/icon.svg" },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={GeistSans.variable + " " + GeistMono.variable}
    >
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{document.documentElement.dataset.theme=localStorage.getItem('pitchaudit-theme')||'light'}catch{}",
          }}
        />
        {children}
      </body>
    </html>
  );
}

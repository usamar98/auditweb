import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import "./marketing-studio.css";
export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  ),
  title: {
    default: "PitchAudit — Opportunity intelligence for agencies",
    template: "%s | PitchAudit",
  },
  description:
    "Discover businesses with website improvement opportunities, qualify prospects with evidence and build personalized proposals.",
  icons: { icon: "/icon.svg" },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
  openGraph: { type: "website", siteName: "PitchAudit" },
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

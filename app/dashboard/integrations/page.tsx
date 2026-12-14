import Link from "next/link";
import { Heading, Panel, Badge } from "@/components/workspace/ui";
import { requireWorkspace } from "@/lib/server/session";
import { telegramConfig } from "@/lib/server/proposal-telegram";
import { voiceConfigured } from "@/lib/server/pitch-video";
import { adSearchConfigured } from "@/lib/agency/ad-source";
import {
  directoryConfigured,
  googleMapsLookupLimit,
} from "@/lib/server/discovery-config";
export default async function Integrations() {
  await requireWorkspace();
  const mapsLimit = googleMapsLookupLimit();
  const providers = [
    [
      "UK Find a Tender",
      process.env.RADAR_UK_ENABLED === "false" ? "Disabled" : "Enabled",
      "Shared public procurement feed. Last successful sync appears in Buyer Radar.",
      "/dashboard/radar",
    ],
    [
      "Business discovery",
      directoryConfigured()
        ? "Licensed and open sources configured"
        : "Open sources enabled",
      "OpenStreetMap and Overture Places are supplemented by French and Brazilian business registers. Discover also checks EU and Brazilian tenders on paid searches.",
      "/dashboard/discover",
    ],
    [
      "Mexico · INEGI DENUE",
      process.env.INEGI_DENUE_TOKEN?.trim() ? "Configured" : "Optional token required",
      "Adds Mexican business listings with public contact details where available.",
      "/dashboard/discover",
    ],
    [
      "Google Maps in Discover",
      mapsLimit ? "Automatic checks configured" : "Automatic checks off",
      mapsLimit
        ? `Paid workspaces can check up to ${mapsLimit} ${mapsLimit === 1 ? "lead" : "leads"} per search for a website and public contacts. DataForSEO bills each lookup.`
        : "Automatic checks require a licensed DataForSEO account and Google Maps Live enabled on the server. You can still open listings manually.",
      "/dashboard/discover",
    ],
    [
      "Advertiser search",
      adSearchConfigured() ? "Search configured" : "Setup required",
      "Ad Opportunities finds advertisers by city or state on Google, Bing and Yahoo, and checks their recent creatives in Google Ads Transparency Center.",
      "/dashboard/ads",
    ],
    [
      "Audit interpretation",
      process.env.AI_API_KEY && process.env.AI_MODEL
        ? "AI configured"
        : "Evidence rules enabled",
      "Recommendations use the issues recorded in the audit.",
      "/dashboard/audits",
    ],
    [
      "Proposal email",
      process.env.RESEND_API_KEY && process.env.EMAIL_FROM
        ? "Sender configured"
        : "Setup required",
      "Send a requested proposal from a verified domain.",
      "/dashboard/proposals",
    ],
    [
      "Telegram",
      telegramConfig() ? "Bot configured" : "Manual sharing available",
      "Direct delivery requires the client to start the connected bot.",
      "/dashboard/proposals",
    ],
    [
      "Video narration",
      voiceConfigured() ? "Provider configured" : "Captions available",
      "Recording runs in the browser. Optional AI narration uses the approved script.",
      "/dashboard/videos",
    ],
  ];
  return (
    <>
      <Heading
        title="Integrations"
        description="Configuration for this installation. Each workspace keeps its own prospects, drafts and consent records."
      />
      <div className="wk-two">
        {providers.map(([name, state, copy, url]) => (
          <Panel key={name} title={name}>
            <Badge>{state}</Badge>
            <p>{copy}</p>
            <Link className="wk-text-link" href={url}>
              Open tool
            </Link>
          </Panel>
        ))}
      </div>
    </>
  );
}

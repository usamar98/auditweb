import { TrackerConfig } from "@/components/tracker-config";
import { HomeHeader, HomeFooter } from "@/components/home/home-shell";
import { HomeContent } from "@/components/home/home-content";
import "./home.css";
import { connection } from "next/server";
import { getActiveOffer } from "@/lib/pricing";
import { homeDescription, homeTitle, publicMetadata } from "@/lib/seo";
import { HomeSchema } from "@/components/page-schema";
export const metadata = publicMetadata("/", homeTitle, homeDescription);
export default async function Home() {
  await connection();
  // eslint-disable-next-line react-hooks/purity -- This request timestamp is serialized so the countdown hydrates with the same value.
  const startedAt = Date.now();
  const offer = getActiveOffer(startedAt);
  return (
    <div className="marketing launch-home">
      <HomeSchema offer={offer} />
      <HomeHeader />
      <main id="main-home">
        <HomeContent initial={offer.id} startedAt={startedAt} />
      </main>
      <HomeFooter privacy={<TrackerConfig />} />
    </div>
  );
}

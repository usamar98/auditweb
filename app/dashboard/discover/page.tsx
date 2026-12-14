import { Discover } from "@/components/workspace/discover";
import {
  adSearchConfigured,
  googleMapsLookupLimit,
} from "@/lib/server/discovery-config";
import "./discover.css";
import "../ads/ads.css";
import "../leads/leads.css";
export default function Page() {
  return (
    <Discover
      mapsLimit={googleMapsLookupLimit()}
      adsConfigured={adSearchConfigured()}
    />
  );
}

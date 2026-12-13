import { Discover } from "@/components/workspace/discover";
import { googleMapsLookupLimit } from "@/lib/server/discovery-config";
import "./discover.css";
export default function Page() {
  return <Discover mapsLimit={googleMapsLookupLimit()} />;
}

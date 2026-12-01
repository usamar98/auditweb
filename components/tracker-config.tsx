import { TrackingSettings } from "./tracking-settings";
export function TrackerConfig() {
  const raw = process.env.SHIP_OR_DIE_SCRIPT_SRC || "";
  const src = raw.startsWith("https://") ? raw : "";
  const data = JSON.parse(
    process.env.SHIP_OR_DIE_SCRIPT_DATA_JSON || "{}",
  ) as Record<string, string>;
  return <TrackingSettings src={src} attributes={data} />;
}

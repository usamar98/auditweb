import type { Opportunity } from "./types";
import type { ProspectSignals } from "@/components/workspace/types";

export const emptyResearchFilters = {
  technology: "",
  minReviews: "",
  performance: "",
  contact: "",
  issue: "",
  activity: "",
};
export type ResearchFilters = typeof emptyResearchFilters;
export const discoveryPresets = [
  {
    name: "Roofing · mobile experience",
    industry: "Roofing",
    filters: { issue: "viewport" },
  },
  {
    name: "Dentists · appointment booking",
    industry: "Dentists",
    filters: { issue: "booking" },
  },
  {
    name: "Restaurants · online booking",
    industry: "Restaurants",
    filters: { issue: "booking" },
  },
  {
    name: "Clothing stores · Shopify performance",
    industry: "Clothing stores",
    filters: { technology: "Shopify", performance: "70" },
  },
  {
    name: "Professional services · WordPress maintenance",
    industry: "Law firms",
    filters: { technology: "WordPress" },
  },
  {
    name: "HVAC · business inquiries",
    industry: "HVAC",
    filters: { contact: "absent" },
  },
] as const;
export function matchesResearchFilters(
  item: Opportunity,
  f: ResearchFilters,
  prior?: ProspectSignals,
) {
  const signals = item.pageSignals,
    technology = [
      ...(signals?.technologies || []),
      ...(prior?.technology || []),
    ];
  const performance = prior?.performance ?? signals?.mobileScore;
  return (
    (!f.technology || technology.includes(f.technology)) &&
    (!f.minReviews ||
      (item.reviewCount != null && item.reviewCount >= Number(f.minReviews))) &&
    (!f.performance ||
      (performance != null && performance < Number(f.performance))) &&
    (!f.contact || signals?.contact === (f.contact === "present")) &&
    (!f.issue ||
      (f.issue === "booking"
        ? signals?.booking === false
        : f.issue === "viewport"
          ? signals?.viewport === false
          : item.evidence.some((e) => e.label === f.issue))) &&
    (!f.activity ||
      (prior?.advertising === "Confirmed advertising activity" &&
        !!prior.advertisingObservedAt &&
        Date.parse(prior.advertisingObservedAt) <= Date.now() &&
        Date.parse(prior.advertisingObservedAt) >= Date.now() - 30 * 86400000))
  );
}

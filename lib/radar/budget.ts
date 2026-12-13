import type { Opportunity } from "./model";

export const budget = (
  o: Pick<
    Opportunity,
    "budget_min" | "budget_max" | "budget_estimate" | "currency"
  >,
) => {
  const money = (n: number) =>
    new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n) +
    " " +
    (o.currency || "");
  if (o.budget_min !== null || o.budget_max !== null)
    return [
      o.budget_min !== null ? "From " + money(o.budget_min) : null,
      o.budget_max !== null ? "Up to " + money(o.budget_max) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  return o.budget_estimate !== null
    ? money(o.budget_estimate) + " source estimate"
    : "Unknown";
};

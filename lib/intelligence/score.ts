import type { AuditResult, Finding, Score, ScoreFactor } from "./types";

const categoryTerms: Record<string, RegExp> = {
  SEO: /seo|search|content|wordpress/i,
  Conversion:
    /landing|conversion|ppc|marketing|automation|design|lead|paid|ads/i,
  Performance: /performance|speed|web|development|wordpress/i,
  Accessibility: /accessibility|web|design|development/i,
  Security: /maintenance|web|development/i,
};
function weight(f: Finding) {
  return { high: 9, medium: 5, low: 2 }[f.severity];
}
export function scoreOpportunity(
  findings: Finding[],
  services: string[],
  status: AuditResult["advertising"]["status"],
): Score {
  const needs = findings.filter((f) => f.category !== "Conversion");
  const conversion = findings.filter((f) => f.category === "Conversion");
  const matches = findings.filter((f) =>
    services.some(
      (service) =>
        categoryTerms[f.category].test(service) ||
        service.toLowerCase() === f.service.toLowerCase(),
    ),
  );
  const commercial =
    status === "Confirmed advertising activity"
      ? 20
      : status === "Advertising technology detected"
        ? 6
        : 0;
  const factors: ScoreFactor[] = [
    {
      name: "Website improvement needs",
      points: Math.min(
        25,
        needs.reduce((n, f) => n + weight(f), 0),
      ),
      max: 25,
      reason:
        needs.length + " measured website findings, weighted by severity.",
    },
    {
      name: "Conversion opportunities",
      points: Math.min(
        25,
        conversion.reduce((n, f) => n + weight(f) * 1.5, 0),
      ),
      max: 25,
      reason: conversion.length + " conversion findings in the inspected page.",
    },
    {
      name: "Commercial intent",
      points: commercial,
      max: 20,
      reason:
        status === "Advertising activity unknown"
          ? "No verified advertising evidence available."
          : status + ".",
    },
    {
      name: "Agency service fit",
      points: Math.min(20, matches.length * 5),
      max: 20,
      reason: services.length
        ? matches.length + " findings matched the agency’s selected services."
        : "No service preferences were supplied.",
    },
    {
      name: "Evidence quality",
      points: Math.min(
        10,
        findings.reduce((n, f) => n + (f.confidence === "high" ? 2 : 1), 0),
      ),
      max: 10,
      reason: "Awarded for findings with recorded page evidence.",
    },
  ];
  for (const factor of factors) factor.points = Math.round(factor.points);
  const total = factors.reduce((n, f) => n + f.points, 0);
  return {
    total,
    label:
      total >= 80
        ? "High priority"
        : total >= 60
          ? "Strong opportunity"
          : total >= 40
            ? "Moderate opportunity"
            : "Low priority",
    version: "evidence-v1",
    factors,
  };
}

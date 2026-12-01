import type { AuditResult, Category } from "./intelligence/types";

export function publicReport(audit: AuditResult, kind: string) {
  const { findings, raw } = audit;
  const categories: Category[] | null =
    kind === "landing-page-grader"
      ? ["Conversion", "Performance"]
      : kind === "website-redesign-checker"
        ? ["Accessibility", "Conversion", "Performance"]
        : null;
  const selected = (
    categories
      ? findings.filter((f) => categories.includes(f.category))
      : findings
  ).slice(0, 3);
  const facts =
    kind === "landing-page-grader"
      ? [
          ["Action links observed", String(raw.links.actions)],
          ["Forms observed", String(raw.forms.total)],
          [
            "Mobile performance",
            raw.performance.mobile?.score?.toString() ?? "Unmeasured",
          ],
        ]
      : kind === "website-redesign-checker"
        ? [
            [
              "Mobile viewport declaration",
              raw.viewport ? "Observed" : "Not observed",
            ],
            ["Images without alt text", String(raw.images.missingAlt)],
            ["Unlabeled form fields", String(raw.forms.unlabeledFields)],
          ]
        : [
            ["Page title", raw.title || "Not observed"],
            ["Page headings", String(raw.headings.length)],
            ["Internal links observed", String(raw.links.internal)],
          ];
  return {
    findings: selected,
    score: audit.score,
    recommendations: {
      summary: categories
        ? selected.length +
          " relevant observations are included in this limited report."
        : audit.recommendations.summary,
    },
    limitations: audit.limitations,
    facts,
  };
}

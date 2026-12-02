import { compareAdCopy } from "@/lib/ad-relevance";
import type { AuditResult } from "@/lib/intelligence/types";

export interface AdPageInput {
  copy: string;
  landingUrl: string;
  landingText?: string;
}
export interface AdPageProvider {
  id: string;
  compare(
    input: AdPageInput,
    audit: AuditResult | null,
  ): {
    basis: string;
    summary: string;
    signals: { label: string; value: string }[];
  };
}
export const manualAdPage: AdPageProvider = {
  id: "manual",
  compare(input, audit) {
    const canonical = (url: string) => {
      const value = new URL(url);
      value.hash = "";
      return value.href;
    };
    const matched =
      !!audit && canonical(input.landingUrl) === canonical(audit.url);
    const raw = matched ? audit!.raw : null;
    if (!raw && !input.landingText?.trim())
      throw new Error(
        "Paste the landing page text for a URL without a matching audit.",
      );
    const review = compareAdCopy(
      input.copy,
      raw || { title: "", description: input.landingText!, headings: [] },
    );
    const signals = [
      {
        label: "Offer terms on the page",
        value: review.matched.join(", ") || "None of the supplied terms",
      },
      {
        label: "Offer terms to review",
        value: review.absent.join(", ") || "None",
      },
      {
        label: "Mobile performance",
        value:
          raw?.performance?.mobile?.score == null
            ? "Unknown"
            : String(raw.performance.mobile.score) + "/100",
      },
      {
        label: "Visible action on mobile",
        value:
          raw?.rendered?.visiblePrimaryAction == null
            ? "Unknown"
            : raw.rendered.visiblePrimaryAction
              ? "Observed"
              : "Not observed in the captured viewport",
      },
      {
        label: "Booking link",
        value:
          raw?.links?.booking == null
            ? "Unknown"
            : raw.links.booking
              ? "Detected"
              : "Not detected in the audited page",
      },
      {
        label: "Required form fields",
        value: raw?.forms ? String(raw.forms.requiredFields) : "Unknown",
      },
      {
        label: "Sampled broken links",
        value: raw?.checkedLinks?.length
          ? String(raw.checkedLinks.filter((l) => l.status >= 400).length)
          : "Unknown",
      },
      {
        label: "Related findings",
        value: matched
          ? (audit!.findings || [])
              .filter((f) =>
                /form|booking|mobile|heading|navigation|call to action/i.test(
                  f.title,
                ),
              )
              .map((f) => f.title)
              .slice(0, 4)
              .join(" · ") || "No related findings recorded"
          : "Unknown",
      },
    ];
    return {
      basis: raw ? "Website audit" : "User-supplied landing page text",
      summary: raw
        ? review.summary
        : `${review.matched.length} of ${review.matched.length + review.absent.length} distinct ad terms appear in the supplied page text.`,
      signals,
    };
  },
};

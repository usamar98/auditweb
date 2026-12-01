import type { AuditRaw } from "./intelligence/types";

const common = new Set(
  "the and are for with from your you our this that now get today near more into about click here an a on in at of to we us or is it".split(
    " ",
  ),
);
function terms(text: string) {
  return new Set(
    (
      text
        .toLocaleLowerCase("en-US")
        .normalize("NFKC")
        .match(/[\p{L}\p{N}]+/gu) || []
    ).filter((word) => word.length >= 2 && !common.has(word)),
  );
}
export function compareAdCopy(
  copy: string,
  raw: Pick<AuditRaw, "title" | "description" | "headings">,
) {
  const advertised = [...terms(copy)].slice(0, 60);
  const page = terms(
    [raw.title, raw.description, ...raw.headings.map((h) => h.text)].join(" "),
  );
  const matched = advertised.filter((term) => page.has(term));
  const absent = advertised.filter((term) => !page.has(term));
  return {
    matched,
    absent,
    summary:
      matched.length +
      " of " +
      advertised.length +
      " distinct ad terms appear in the audited title, description or headings.",
  };
}

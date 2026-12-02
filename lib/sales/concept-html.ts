import type { Concept } from "@/components/workspace/types";
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ]!,
  );
export function conceptHtml(c: Concept, name: string) {
  const esc = (value?: string) => escapeHtml(value || "");
  const cssColor = /^#[\da-f]{6}$/i.test(c.color || "") ? c.color : "#265747";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(name)} · Proposed concept</title><style>body{margin:auto;max-width:58rem;padding:clamp(1rem,6vw,5rem);font:1.08rem/1.6 ${c.font === "serif" ? "Georgia,serif" : "system-ui,sans-serif"};color:#16261e;background:#fafbf7}header,footer{border-block:1px solid #ccd5cd;padding:1rem 0}h1{font-size:clamp(2rem,6vw,4rem);line-height:1.05}.accent{border-left:5px solid ${cssColor};padding:1rem}li{margin:.5rem 0}</style></head><body><header>${esc(name)} · Proposed website concept</header><main><h1>${esc(c.headline)}</h1><p>${esc(c.description)}</p><p class="accent">${esc(c.cta)}</p><h2>Services</h2><ul>${(c.services || []).map((s) => "<li>" + esc(typeof s === "string" ? s : s.title) + "</li>").join("")}</ul><ul>${(c.benefits || []).map((s) => "<li>" + esc(s) + "</li>").join("")}</ul></main><footer>${esc(c.contact)}</footer></body></html>`;
}

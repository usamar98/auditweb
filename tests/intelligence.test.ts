import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isPublicAddress,
  resolvePublicHost,
  validatePublicUrl,
} from "../lib/intelligence/network";
import { deriveFindings, inspectHtml } from "../lib/intelligence/observations";
import {
  defaultRecommendations,
  makeOutreach,
  makeProposal,
  makeRedesign,
} from "../lib/intelligence/generate";
import { scoreOpportunity } from "../lib/intelligence/score";
import { validatePriority } from "../lib/intelligence/providers";
import type { AuditResult } from "../lib/intelligence/types";
import { analyze } from "../worker/analyze";
import { publicReport } from "../lib/public-report";

test("SSRF policy rejects reserved addresses, mapped IPv6 and credential-bearing origins", () => {
  for (const ip of [
    "::1",
    "::ffff:127.0.0.1",
    "fe80::1",
    "2001:db8::1",
    "fc00::1",
    "64:ff9b::7f00:1",
    "10.0.0.1",
    "169.254.169.254",
    "127.0.0.1",
    "100.64.0.1",
    "192.88.99.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
  ])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const input of [
    "https://[::ffff:127.0.0.1]",
    "http://0x7f000001",
    "http://2130706433",
    "ftp://example.org/x",
    "https://user@site.com",
    "http://example.com:8080",
    "http://localhost.",
    "http://metadata.google.internal",
    "file:///c:/boot",
  ])
    assert.throws(() => validatePublicUrl(input), Error, input);
  assert.equal(isPublicAddress("8.8.8.8"), true);
  assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
  assert.equal(
    validatePublicUrl("https://example.org/path?q=test#part").href,
    "https://example.org/path?q=test",
  );
});
test("a mixed public/private DNS answer is rejected before opening a socket", async () => {
  const resolver = async () => [
    { address: "8.8.8.8", family: 4 },
    { address: "192.168.40.2", family: 4 },
  ];
  await assert.rejects(resolvePublicHost("example.org", resolver), /outside/);
});
const url = "https://example.org/";
const html =
  '<html><head><title>Demo roofing</title><script src="https://connect.facebook.net/en_US/fbevents.js"></script></head><body><main><h2>Services</h2><img src="/a.png"><img alt="" src="/decoration.png"><form><label for="name">Name</label><input id="name"><input id="other"><input type="hidden"></form></main></body></html>';
function fixture(): AuditResult {
  const { raw } = inspectHtml(Buffer.from(html), url);
  const findings = deriveFindings(raw, url);
  return {
    version: "audit-v1",
    observedAt: "2025-05-03T12:00:00Z",
    url,
    raw,
    findings,
    technologies: raw.technologyEvidence,
    advertising: {
      status: "Advertising technology detected",
      source: "Meta Pixel",
      observedAt: "2025-05-03T12:00:00Z",
      confidence: "high",
    },
    score: scoreOpportunity(
      findings,
      ["Web design"],
      "Advertising technology detected",
    ),
    recommendations: defaultRecommendations(findings, "Demo roofing"),
    usage: [],
    limitations: [],
  };
}
test("HTML evidence distinguishes missing alt, form labels and unavailable performance", () => {
  const audit = fixture();
  assert.deepEqual(audit.raw.images, { total: 2, missingAlt: 1 });
  assert.equal(audit.raw.forms.unlabeledFields, 1);
  assert.equal(audit.raw.title, "Demo roofing");
  assert.ok(audit.technologies.some((t) => t.name === "Meta Pixel"));
  assert.ok(
    audit.findings.every(
      (f) =>
        f.pageUrl === url &&
        f.evidence &&
        f.recommendation &&
        f.source === "observed",
    ),
  );
  assert.ok(!audit.findings.some((f) => f.category === "Performance"));
});
test("public tools limit findings and distinguish missing measurements from measured scores",()=>{
  const audit=fixture();
  const landing=publicReport(audit,"landing-page-grader");
  const redesign=publicReport(audit,"website-redesign-checker");
  assert.ok(landing.findings.length<=3);
  assert.ok(landing.findings.every(f=>["Conversion","Performance"].includes(f.category)));
  assert.ok(landing.facts.some(([k,v])=>k==="Mobile performance"&&v==="Unmeasured"));
  assert.ok(redesign.facts.some(([k,v])=>k==="Images without alt text"&&v==="1"));
});
test("scores are capped, reproducible and respond to the agency’s selected services", () => {
  const audit = fixture();
  const general = scoreOpportunity(
    audit.findings,
    [],
    "Advertising activity unknown",
  );
  assert.ok(audit.score.total > general.total);
  assert.equal(
    audit.score.total,
    audit.score.factors.reduce((n, f) => n + f.points, 0),
  );
  assert.ok(
    audit.score.factors.every((f) => f.points <= f.max && f.points >= 0),
  );
  assert.deepEqual(
    general,
    scoreOpportunity(audit.findings, [], "Advertising activity unknown"),
  );
  const pixel = audit.score.factors.find(
    (f) => f.name === "Commercial intent",
  )!;
  assert.ok(pixel.points > 0 && pixel.points < pixel.max);
});
test("AI priorities accept only known finding IDs, unique selections and approved discussion roles", () => {
  const f = fixture().findings;
  assert.equal(
    validatePriority(
      { priority: [{ findingId: f[0].id, focus: "visitor" }] },
      f,
    ).length,
    1,
  );
  for (const value of [
    { priority: [] },
    { priority: [{ findingId: "made-up", focus: "sales" }] },
    { priority: [{ findingId: f[0].id, focus: "visitor", traffic: 35000 }] },
    { priority: Array(2).fill({ findingId: f[0].id, focus: "visitor" }) },
  ])
    assert.throws(() => validatePriority(value, f));
});
test("industry concepts, editable proposal sections and outreach cite the recorded audit", () => {
  const args = {
    audit: fixture(),
    businessName: "Demo roofing",
    agencyName: "Demo agency",
    industry: "Roofing",
  };
  const redesign = makeRedesign(args);
  assert.equal(redesign.industry, "Roofing");
  assert.ok(redesign.cta.toLowerCase().includes("roof"));
  const proposal = makeProposal({
    ...args,
    redesign,
    price: 800,
    currency: "USD",
    contactEmail: "demo@example.org",
  });
  assert.ok(
    proposal.sections.some(
      (s) =>
        s.key === "redesign" && s.enabled && s.body.includes(redesign.headline),
    ),
  );
  assert.ok(
    proposal.sections.find((s) => s.key === "findings")?.body.includes(url),
  );
  assert.ok(
    proposal.sections.find((s) => s.key === "pricing")?.body.includes("800"),
  );
  assert.ok(
    makeOutreach({
      ...args,
      format: "SEO service pitch",
      tone: "Friendly",
    }).startsWith("Hi Demo roofing team"),
  );
});
test("worker rejects disallowed jobs before provider calls", async () => {
  await assert.rejects(
    analyze({
      id: "test",
      lease: "lease",
      services: [],
      url: "http://127.0.0.1/admin",
    }),
    /outside/,
  );
});

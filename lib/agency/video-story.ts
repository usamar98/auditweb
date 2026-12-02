export interface PitchStoryboard {
  business: string;
  agency: string;
  headline: string;
  description: string;
  cta: string;
  color: string;
  finding: string;
  evidence: string;
  improvement: string;
  nextStep: string;
  services: string[];
  script: string;
}
export function pitchStoryboard(input: {
  business: string;
  agency: string;
  design: {
    headline: string;
    description?: string;
    cta?: string;
    color?: string;
    services?: string[];
  };
  finding: { title: string; evidence: string; recommendation: string };
}): PitchStoryboard {
  const line = (s: string | undefined, max: number) =>
    (s || "")
      .replace(/[\u0000-\u001f<>]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  const business = line(input.business, 100),
    agency = line(input.agency, 100),
    finding = line(input.finding.title, 120),
    evidence = line(input.finding.evidence, 190);
  const improvement = line(input.finding.recommendation, 180),
    headline = line(input.design.headline, 120),
    cta = line(input.design.cta, 65) || "Get in touch";
  const nextStep = "Review the proposed scope with " + agency + ".";
  return {
    business,
    agency,
    headline,
    cta,
    finding,
    evidence,
    improvement,
    nextStep,
    description: line(input.design.description, 180),
    color: /^#[0-9a-f]{6}$/i.test(input.design.color || "")
      ? input.design.color!
      : "#16664d",
    services: (input.design.services || [])
      .filter((s) => typeof s === "string")
      .slice(0, 3)
      .map((s) => line(s, 50)),
    script: [
      agency + " prepared this website review for " + business + ".",
      finding + ".",
      evidence,
      improvement,
      "The proposed concept leads with “" +
        headline +
        "” and invites people to “" +
        cta +
        "”.",
      nextStep,
    ]
      .join(" ")
      .slice(0, 1200),
  };
}

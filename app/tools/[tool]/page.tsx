import { notFound } from "next/navigation";
import Link from "next/link";
import { toolsList } from "@/lib/marketing";
import { publicMetadata } from "@/lib/seo";
import { PageSchema } from "@/components/page-schema";
import { PublicFrame } from "@/components/public-page";
import { Faq } from "@/components/marketing-content";
import { PublicAuditTool, RoiCalculator } from "@/components/free-tools";
type Props = { params: Promise<{ tool: string }> };
export const dynamicParams = false;
export function generateStaticParams() {
  return toolsList.map((t) => ({ tool: t.slug }));
}
export async function generateMetadata({ params }: Props) {
  const { tool } = await params;
  const t = toolsList.find((x) => x.slug === tool);
  if (!t) notFound();
  return publicMetadata("/tools/" + tool, t.title, t.description);
}
export default async function ToolPage({ params }: Props) {
  const { tool } = await params;
  const t = toolsList.find((x) => x.slug === tool);
  if (!t) notFound();
  const roi = tool === "website-roi-calculator";
  return (
    <PublicFrame
      label="Free agency tools"
      title={t.title}
      description={t.description}
    >
      <PageSchema
        path={"/tools/" + tool}
        title={t.title}
        description={t.description}
        parent={{ path: "/tools", title: "Free agency tools" }}
      />
      {roi ? <RoiCalculator /> : <PublicAuditTool kind={tool} />}
      <div className="tool-layout subsection">
        <div>
          <h2>{t.guide.question}</h2>
          <p>{t.guide.answer}</p>
          <p>{t.guide.example}</p>
          {tool === "website-redesign-checker" && (
            <p>
              Check that each field’s label describes its purpose and that
              assistive technology can associate the two.{" "}
              <a
                className="guide-source"
                href="https://www.w3.org/WAI/tutorials/forms/labels/"
              >
                W3C’s guide to labeling form controls
              </a>
            </p>
          )}
          {tool === "landing-page-grader" && (
            <p>
              The mobile performance score comes from a simulated Lighthouse run
              when available.{" "}
              <a
                className="guide-source"
                href="https://developers.google.com/speed/docs/insights/v5/about"
              >
                How Google measures PageSpeed performance
              </a>
            </p>
          )}
          <Link className="text-action" href={t.guide.link[1]}>
            {t.guide.link[0]}
          </Link>
        </div>
        <Faq
          items={
            roi
              ? [
                  [
                    "Does this calculator measure profit or payback time?",
                    "It estimates the change in gross revenue from your assumptions. To estimate profit or payback time, you also need the redesign cost, delivery costs and the period over which you expect the change to last.",
                  ],
                  [
                    "What happens if conversion falls?",
                    "The model displays the negative difference in estimated leads, customers and gross revenue.",
                  ],
                ]
              : [
                  [
                    "Does the free tool inspect my whole site?",
                    "Submit the specific public page you want reviewed. A service page, campaign landing page and homepage can have different findings. Each report describes the page analyzed and the evidence available during that run.",
                  ],
                  [
                    "Can I audit a private page?",
                    "Submit a publicly accessible URL. The worker respects site access restrictions and stops when it cannot collect evidence.",
                  ],
                ]
          }
        />
      </div>
      <div className="related-tools">
        {toolsList
          .filter((x) => x.slug !== tool)
          .map((x) => (
            <Link key={x.slug} href={"/tools/" + x.slug}>
              {x.short}
            </Link>
          ))}
      </div>
    </PublicFrame>
  );
}

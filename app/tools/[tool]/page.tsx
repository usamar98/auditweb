import { notFound } from "next/navigation";
import Link from "next/link";
import { toolsList } from "@/lib/marketing";
import { PublicFrame } from "@/components/public-page";
import { Faq } from "@/components/marketing-content";
import { PublicAuditTool, RoiCalculator } from "@/components/free-tools";
type Props = { params: Promise<{ tool: string }> };
export function generateStaticParams() {
  return toolsList.map((t) => ({ tool: t.slug }));
}
export async function generateMetadata({ params }: Props) {
  const { tool } = await params;
  const t = toolsList.find((x) => x.slug === tool);
  return {
    title: t?.title,
    description: t?.description,
    alternates: { canonical: "/tools/" + tool },
  };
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
      {roi ? <RoiCalculator /> : <PublicAuditTool kind={tool} />}
      <div className="tool-layout subsection">
        <div>
          <h2>About this tool</h2>
          <p>
            {roi
              ? "The calculator starts with editable sample assumptions. Estimated clicks equal spend divided by cost per click. Changes in leads, customers and gross revenue follow from the rates you enter."
              : "The tool reviews a public page using bounded, automated observations. The report includes the evidence available at the time of analysis."}
          </p>
          <Link className="text-action" href="/register">
            Save prospects in a free workspace
          </Link>
        </div>
        <Faq
          items={
            roi
              ? [
                  [
                    "Is this a forecast?",
                    "All figures are hypothetical scenarios based on the assumptions you enter. Compare your results with measured business data.",
                  ],
                  [
                    "What happens if conversion falls?",
                    "The model displays the negative difference in estimated leads, customers and gross revenue.",
                  ],
                ]
              : [
                  [
                    "What does the free analysis include?",
                    "A limited set of website observations, suggested improvements and an evidence-based opportunity score.",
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

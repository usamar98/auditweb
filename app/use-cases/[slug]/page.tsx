import Link from "next/link";
import { notFound } from "next/navigation";
import { cases } from "@/lib/marketing";
import { PublicFrame } from "@/components/public-page";
type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() {
  return cases.map((c) => ({ slug: c.slug }));
}
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const c = cases.find((x) => x.slug === slug);
  return {
    title: c?.name,
    description: c?.intro,
    alternates: { canonical: "/use-cases/" + slug },
  };
}
export default async function UseCase({ params }: Props) {
  const { slug } = await params;
  const c = cases.find((x) => x.slug === slug);
  if (!c) notFound();
  return (
    <PublicFrame label={c.industry} title={c.name} description={c.intro}>
      <div className="article-copy">
        <h2>What to look for</h2>
        <p>{c.detail}</p>
        <h3>What you can deliver</h3>
        <p>{c.outcome}</p>
        <Link className="pa-btn pa-btn-primary" href="/tools/website-audit">
          Analyze a prospect website
        </Link>
        <Link className="text-action" href="/examples">
          Explore sample reports
        </Link>
      </div>
    </PublicFrame>
  );
}

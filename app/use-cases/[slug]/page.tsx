import Link from "next/link";
import { notFound } from "next/navigation";
import { cases } from "@/lib/marketing";
import { publicMetadata } from "@/lib/seo";
import { PageSchema } from "@/components/page-schema";
import { PublicFrame } from "@/components/public-page";
type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() {
  return cases.map((c) => ({ slug: c.slug }));
}
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const c = cases.find((x) => x.slug === slug);
  if (!c) notFound();
  return publicMetadata("/use-cases/" + slug, c.name, c.intro);
}
export default async function UseCase({ params }: Props) {
  const { slug } = await params;
  const c = cases.find((x) => x.slug === slug);
  if (!c) notFound();
  return (
    <PublicFrame label={c.industry} title={c.name} description={c.intro}>
      <PageSchema
        path={"/use-cases/" + slug}
        title={c.name}
        description={c.intro}
      />
      <div className="article-copy">
        <h2>What to look for</h2>
        <p>{c.detail}</p>
        <h2>{c.example.heading}</h2>
        <p>{c.example.scope}</p>
        <h3>What to agree with the client</h3>
        <p>{c.example.review}</p>
        <h3>What you can deliver</h3>
        <p>{c.outcome}</p>
        <Link className="pa-btn pa-btn-primary" href={c.example.link[1]}>
          {c.example.link[0]}
        </Link>
        <Link className="text-action" href="/features">
          Explore agency features and service guides
        </Link>
      </div>
    </PublicFrame>
  );
}

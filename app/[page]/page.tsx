import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getActiveOffer } from "@/lib/pricing";
import { PublicPage } from "@/components/public-page";
import { publicPages } from "@/lib/pages";
import { publicMetadata } from "@/lib/seo";
import { PageSchema } from "@/components/page-schema";
type Props = {
  params: Promise<{ page: string }>;
  searchParams: Promise<{ view?: string }>;
};
export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(publicPages).map((page) => ({ page }));
}
export async function generateMetadata({ params }: Props) {
  const { page } = await params;
  if (!Object.hasOwn(publicPages, page)) notFound();
  const { title, description } = publicPages[page];
  return publicMetadata("/" + page, title, description);
}
export default async function Page({ params, searchParams }: Props) {
  const { page } = await params;
  if (!Object.hasOwn(publicPages, page)) notFound();
  if (page === "pricing") await connection();
  return (
    <>
      <PageSchema
        path={"/" + page}
        {...publicPages[page]}
        type={
          page === "tools" || page === "examples"
            ? "CollectionPage"
            : page === "contact"
              ? "ContactPage"
              : "WebPage"
        }
      />
      <PublicPage
        slug={page}
        initialOffer={page === "pricing" ? getActiveOffer().id : undefined}
        view={page === "examples" ? (await searchParams).view : undefined}
      />
    </>
  );
}

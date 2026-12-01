import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getActiveOffer } from "@/lib/pricing";
import { PublicPage } from "@/components/public-page";
import { publicPages } from "@/lib/pages";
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
  return { ...publicPages[page], alternates: { canonical: "/" + page } };
}
export default async function Page({ params, searchParams }: Props) {
  const { page } = await params;
  if (!Object.hasOwn(publicPages, page)) notFound();
  if (page === "pricing") await connection();
  return (
    <PublicPage
      slug={page}
      initialOffer={page === "pricing" ? getActiveOffer().id : undefined}
      view={page === "examples" ? (await searchParams).view : undefined}
    />
  );
}

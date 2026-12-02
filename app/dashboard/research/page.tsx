import { ResearchFinder } from "@/components/research/finder";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  return (
    <ResearchFinder
      view={
        (await searchParams).view === "technology" ? "technology" : "contacts"
      }
    />
  );
}

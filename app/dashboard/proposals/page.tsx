import { StudioList } from "@/components/workspace/studio";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ preparing?: string }>;
}) {
  const { preparing } = await searchParams;
  return (
    <StudioList
      proposals
      preparing={typeof preparing === "string" ? preparing : undefined}
    />
  );
}

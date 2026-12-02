import { PitchVideos } from "@/components/workspace/pitch-videos";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ auditId?: string }>;
}) {
  const params = await searchParams;
  return <PitchVideos initial={params.auditId || ""} />;
}

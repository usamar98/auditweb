import { RedesignEditor } from "@/components/workspace/studio";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RedesignEditor id={id} />;
}

import { ProspectWorkspace } from "@/components/research/prospect-workspace";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ProspectWorkspace id={(await params).id} />;
}

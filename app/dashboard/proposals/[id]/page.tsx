import { ProposalEditor } from "@/components/workspace/proposal";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProposalEditor id={id} />;
}

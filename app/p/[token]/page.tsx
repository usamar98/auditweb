import { SharedProposal } from "@/components/workspace/proposal";
import "../../workspace.css";
export const metadata = {
  title: "Shared proposal",
  robots: { index: false, follow: false, noarchive: true },
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedProposal token={token} />;
}

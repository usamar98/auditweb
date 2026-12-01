import { notFound } from "next/navigation";
import { Admin } from "@/components/workspace/admin";
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!["users", "subscriptions", "jobs", "usage", "system"].includes(section))
    notFound();
  return <Admin section={section} />;
}

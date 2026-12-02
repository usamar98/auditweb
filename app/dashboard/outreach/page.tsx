import { OutreachStudio } from "@/components/sales/outreach-studio";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ auditId?: string }>;
}) {
  return <OutreachStudio initial={(await searchParams).auditId} />;
}

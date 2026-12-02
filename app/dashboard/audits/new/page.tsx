import { NewAudit } from "@/components/workspace/audits";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ prospect?: string; name?: string }>;
}) {
  const { prospect, name } = await searchParams;
  const initialProspect =
    typeof prospect === "string" && /^[0-9a-f-]{36}$/i.test(prospect)
      ? prospect
      : "";
  return (
    <NewAudit
      initialProspect={initialProspect}
      initialName={typeof name === "string" ? name.slice(0, 160) : ""}
    />
  );
}

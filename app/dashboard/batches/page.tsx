import { BulkPackages } from "@/components/workspace/bulk-packages";
import { uuid } from "@/lib/server/http";
import { checked, getWorkspace, service } from "@/lib/server/session";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ prospect?: string | string[] }>;
}) {
  const raw = (await searchParams).prospect;
  const ids = [
    ...new Set(
      (Array.isArray(raw) ? raw : raw ? [raw] : []).filter(
        (id) => uuid.safeParse(id).success,
      ),
    ),
  ].slice(0, 50);
  if (!ids.length) return <BulkPackages />;
  const workspace = await getWorkspace();
  if (!workspace) return <BulkPackages />;
  const db = service();
  const limit =
    checked(
      await db
        .from("agency_resource_limits")
        .select("bulk_limit")
        .eq("plan_id", workspace.plan)
        .maybeSingle(),
    )?.bulk_limit || 0;
  if (!limit) return <BulkPackages />;
  const records =
    checked(
      await db
        .from("prospects")
        .select("id,name")
        .eq("workspace_id", workspace.id)
        .in("id", ids)
        .not("url", "is", null),
    ) ?? [];
  const selected = ids
    .flatMap((id) => records.filter((record) => record.id === id))
    .slice(0, limit);
  return <BulkPackages initialSelection={selected} />;
}

import { handle, HttpError, uuid } from "@/lib/server/http";
import {
  checked,
  limit,
  requireWorkspace,
  service,
} from "@/lib/server/session";
export const GET = (req: Request) =>
  handle(async () => {
    const wid = (await requireWorkspace()).id,
      bid = uuid.parse(new URL(req.url).searchParams.get("id")),
      db = service();
    await limit("export-packages:" + wid, 15, 60);
    const batch = checked(
      await db
        .from("pitch_batches")
        .select("id")
        .eq("workspace_id", wid)
        .eq("id", bid)
        .maybeSingle(),
    );
    if (!batch) throw new HttpError(404, "Batch not found.");
    const items =
      checked(
        await db
          .from("pitch_batch_items")
          .select("prospect_id,proposal_id,redesign_id,outreach_id")
          .eq("workspace_id", wid)
          .eq("batch_id", bid)
          .eq("status", "done")
          .limit(50),
      ) ?? [];
    if (!items.length)
      throw new HttpError(
        409,
        "Generate at least one package before exporting.",
      );
    const ids = (key: keyof (typeof items)[number]) =>
      items.map((item) => item[key]).filter(Boolean);
    const [prospects, proposals, sections, designs, drafts] = await Promise.all(
      [
        db
          .from("prospects")
          .select("id,name,businesses!inner(source)")
          .eq("workspace_id", wid)
          .eq("businesses.source", "import")
          .in("id", ids("prospect_id"))
          .then(checked),
        db
          .from("proposals")
          .select("id,title,currency,price,timeline")
          .eq("workspace_id", wid)
          .in("id", ids("proposal_id"))
          .then(checked),
        db
          .from("proposal_sections")
          .select("proposal_id,title,body,position")
          .eq("workspace_id", wid)
          .eq("enabled", true)
          .in("proposal_id", ids("proposal_id"))
          .order("position")
          .then(checked),
        db
          .from("redesign_projects")
          .select("id,content")
          .eq("workspace_id", wid)
          .in("id", ids("redesign_id"))
          .then(checked),
        db
          .from("outreach_drafts")
          .select("id,body")
          .eq("workspace_id", wid)
          .in("id", ids("outreach_id"))
          .then(checked),
      ],
    );
    const packages = items.flatMap((i) => {
      const business = prospects?.find((p) => p.id === i.prospect_id);
      if (!business) return [];
      return [
        {
          business: business.name,
          proposal: proposals?.find((p) => p.id === i.proposal_id),
          sections: sections?.filter((s) => s.proposal_id === i.proposal_id),
          concept: designs?.find((d) => d.id === i.redesign_id)?.content,
          outreach: drafts?.find((d) => d.id === i.outreach_id)?.body,
        },
      ];
    });
    if (!packages.length)
      throw new HttpError(
        409,
        "This batch contains no completed packages for user-imported businesses eligible for export.",
      );
    return new Response(
      JSON.stringify(
        { packages, omitted: items.length - packages.length },
        null,
        2,
      ),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="sitetopitch-packages.json"',
          "Cache-Control": "private, no-store",
        },
      },
    );
  });

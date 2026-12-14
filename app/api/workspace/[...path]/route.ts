import { leadPage, wonDeals } from "@/lib/server/lead-pipeline";
import { act } from "@/lib/server/actions";
import { savedLeadContacts } from "@/lib/server/discovery-contacts";
import { pitchProgress } from "@/lib/server/quick-pitches";
import { discoveryHub } from "@/lib/server/discovery-markets";
import { scheduleAuditWork } from "@/lib/server/audit-dispatch";
export const maxDuration = 240;
import {
  body,
  handle,
  HttpError,
  ok,
  sameOrigin,
  uuid,
} from "@/lib/server/http";
import { auditDetail, owned, proposalDetail } from "@/lib/server/records";
import { ownerProposalShareUrl } from "@/lib/server/proposal-delivery";
import {
  required,
  checked,
  limit,
  requireWorkspace,
  service,
  signedMedia,
} from "@/lib/server/session";
import { proposalPdf } from "@/lib/server/pdf";
type Context = { params: Promise<{ path: string[] }> };
export const POST = (req: Request, c: Context) =>
  handle(async () => {
    sameOrigin(req);
    const w = await requireWorkspace();
    const [action, ...rest] = (await c.params).path;
    if (rest.length) throw new HttpError(404, "Unknown action.");
    await limit("workspace:" + w.id, 100, 60);
    if (action === "logo") {
      if (
        Number(req.headers.get("content-length")) > 1090000 ||
        !req.headers.get("content-length")
      )
        throw new HttpError(413, "Upload a logo of 1 MB or less.");
      const file = (await req.formData()).get("logo");
      if (!(file instanceof File) || file.size > 1048576)
        throw new HttpError(400, "Choose a PNG, JPEG, or WebP under 1 MB.");
      const b = Buffer.from(await file.arrayBuffer()),
        ext = b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
          ? "png"
          : b[0] === 255 && b[1] === 216
            ? "jpeg"
            : b.toString("ascii", 0, 4) === "RIFF" &&
                b.toString("ascii", 8, 12) === "WEBP"
              ? "webp"
              : null;
      if (!ext) throw new HttpError(400, "Unsupported image.");
      const path = w.id + "/logo." + ext,
        db = service();
      checked(
        await db.storage
          .from("pitchaudit-media")
          .upload(path, b, { upsert: true, contentType: "image/" + ext }),
      );
      checked(
        await db
          .from("agency_branding")
          .update({ logo_path: path })
          .eq("workspace_id", w.id),
      );
      return ok({ logo_url: await signedMedia(path) });
    }
    const data = await act(w, action, await body(req));
    if (
      action === "audit" ||
      action === "bulk-audit" ||
      (action === "quick-pitch" && data?.auditId && !data?.proposalId)
    ) scheduleAuditWork();
    return ok(data);
  });
export const GET = (req: Request, c: Context) =>
  handle(async () => {
    const w = await requireWorkspace(),
      [type, id, variant, ...tail] = (await c.params).path;
    if (tail.length) throw new HttpError(404, "Unknown resource.");
    if (type === "leads" && !id) return ok(await leadPage(w,new URL(req.url).searchParams));
    if (type === "won-deals" && !id) return ok({totals:await wonDeals(w)});
    if (type === "quick-pitches" && !id)
      return ok(await pitchProgress(w.id, new URL(req.url).searchParams.get("request")));
    if (type === "discovery-hub" && !id) {
      const query = new URL(req.url).searchParams;
      return ok(await discoveryHub(w, { page: Number(query.get("page") || 1), ids: query.getAll("id") }));
    }
    if (type === "export" && !id) {
      const rows = [];
      const selected=new URL(req.url).searchParams.getAll("id");
      if(selected.length>100)throw new HttpError(400,"Choose up to 100 prospects.");
      selected.forEach(value=>uuid.parse(value));
      for (let start = 0; start < 25000; start += 1000) {
        let exportQuery = service()
            .from("prospects")
            .select(
              "name,url,industry,location,status,score,businesses!inner(source)",
            )
            .eq("workspace_id", w.id)
            .eq("businesses.source", "import");
        if(selected.length)exportQuery=exportQuery.in("id",selected);
        const next=required(await exportQuery.order("id").range(start,start+999));
        rows.push(...next);
        if (next.length < 1000) break;
      }
      const keys = [
        "name",
        "url",
        "industry",
        "location",
        "status",
        "score",
      ] as const;
      const quote = (v: unknown) => {
        const s = String(v ?? "");
        return (
          '"' +
          (/^[\s]*[=+@\-]/.test(s) ? "'" : "") +
          s.replaceAll('"', '""') +
          '"'
        );
      };
      return new Response(
        [
          keys.join(","),
          ...rows.map((row) => keys.map((k) => quote(row[k])).join(",")),
        ].join("\r\n"),
        {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition":
              'attachment; filename="sitetopitch-prospects.csv"',
            "Cache-Control": "no-store",
          },
        },
      );
    }
    uuid.parse(id);
    if (type === "audits" && !variant) return ok(await auditDetail(w.id, id));
    if (type === "redesigns" && !variant) {
      const redesign = await owned("redesign_projects", w.id, id),
        a = await auditDetail(w.id, redesign.audit_id);
      return ok({ redesign, screenshot: a.screenshot, prospect: a.prospect });
    }
    if (type === "proposals") {
      if (variant === "pdf") {
        if (w.plan === "free")
          throw new HttpError(402, "PDF export requires a paid plan.");
        return proposalPdf(w.id, id);
      }
      if (!variant) {
        const detail = await proposalDetail(w.id, id);
        const pid = detail.proposal.prospect_id;
        const [shareUrl, outreach, contacts] = await Promise.all([
          detail.proposal.status === "published" ? ownerProposalShareUrl(w.id, id) : null,
          service()
            .from("outreach_drafts")
            .select("id,body")
            .eq("workspace_id", w.id)
            .eq("proposal_id", id)
            .limit(1)
            .maybeSingle(),
          savedLeadContacts(w.id, [pid]),
        ]);
        return ok({
          ...detail,
          shareUrl,
          contacts: contacts[pid] ?? [],
          outreach: outreach.error?.code === "42703" ? null : checked(outreach),
        });
      }
    }
    throw new HttpError(404, "Unknown resource.");
  });

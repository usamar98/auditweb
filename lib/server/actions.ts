import { z } from "zod";
import { supportedStages } from "@/lib/research/intelligence";
import {
  makeOutreach,
  makeProposal,
  makeRedesign,
} from "@/lib/intelligence/generate";
import {
  HttpError,
  textField,
  urlField,
  uuid,
} from "./http";
import {
  required,
  authClient,
  checked,
  service,
  type Workspace,
} from "./session";
import { auditDetail, branding, owned, proposalDetail } from "./records";
import { checkout, checkoutSchema, portal, stripeClient } from "./billing";
import { applyServiceTemplate, startQuickPitch, retryQuickPitch } from "./quick-pitches";
import { discover } from "./discovery";
import { findLeadWebsite, saveLeadWebsite } from "./discovery-website";
import { changeProposalLink, restoreProposalLink } from "./proposal-delivery";
import { templates } from "@/lib/sales/types";
import { watchMarket, unwatchMarket, saveOpportunity, unsaveOpportunity, similarOpportunities } from "./discovery-markets";

const status = z.enum(supportedStages);
const list = z.array(z.string().trim().min(1).max(160)).max(40);
const optionalUrl = z.union([z.literal(""), urlField]).optional();
const prospect = z
  .object({
    url: urlField,
    name: textField.optional(),
    industry: textField.optional(),
    location: textField.optional(),
    contact: textField.optional(),
    source: z.enum(["import", "dataforseo"]).optional(),
  })
  .transform((b) => ({ ...b, name: b.name || new URL(b.url).hostname }));
const section = z.object({
  key: z.string().min(1).max(100),
  title: textField.min(1),
  body: z.string().max(30000),
  enabled: z.boolean(),
});
const sections = z.array(section).min(1).max(30);
const settings = z.object({
  name: textField.min(1),
  workspaceType: z.enum(["agency", "solo"]).optional(),
  website: optionalUrl,
  services: list.optional(),
  industries: list.optional(),
  countries: list.optional(),
  cities: list.optional(),
  averageProjectValue: z.number().nonnegative().max(1e12).optional(),
  customerType: textField.optional(),
  notifyEngagement: z.boolean().optional(),
  notifyEngagementEmail: z.boolean().optional(),
});
const brandingSchema = z.object({
  name: textField.optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  website: optionalUrl,
  booking_url: optionalUrl,
  contact_email: z.union([z.string().email(), z.literal("")]).optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});
const redesignSchema = z.object({
  industry: textField,
  headline: textField.min(1),
  description: z.string().max(3000),
  cta: textField,
  services: list,
  benefits: list,
  contact: z.string().max(1000),
  color: z.string().regex(/^#[a-f0-9]{6}$/i),
  font: textField,
  layout: z.enum(["contact-first", "service-first"]),
});
const auditInput = z
  .object({ url: urlField.optional(), prospectId: uuid.optional() })
  .refine((v) => v.url || v.prospectId, {
    message: "Choose a prospect or enter a URL.",
  });
const proposalChanges = z.object({
  id: uuid,
  title: textField.min(1).optional(),
  sections: sections.optional(),
  price: z.number().nonnegative().max(1e12).nullable().optional(),
  timeline: textField.optional(),
  roi: z.record(z.string().max(80), z.number().finite()).nullable().optional(),
});
const rpc = async (name: string, args: Record<string, unknown>) =>
  checked(await service().rpc(name, args));
export async function act(w: Workspace, action: string, raw: unknown) {
  const db = service(),
    wid = w.id;
  switch (action) {
    case "prospect": {
      const b = prospect.parse(raw);
      if (
        b.source === "dataforseo" &&
        process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true"
      )
        throw new HttpError(403, "Licensed storage is disabled.");
      return { id: await rpc("add_prospect", { wid, b }) };
    }
    case "import": {
      const { rows } = z
        .object({ rows: z.array(prospect).min(1).max(500) })
        .parse(raw);
      if (
        rows.some((r) => r.source === "dataforseo") &&
        process.env.DATAFORSEO_LICENSE_CONFIRMED !== "true"
      )
        throw new HttpError(403, "Licensed storage is disabled.");
      return { ids: await rpc("import_prospects", { wid, items: rows }) };
    }
    case "prospect-update": {
      const { id, notes, ...changes } = z
        .object({
          id: uuid,
          status: status.optional(),
          follow_up_at: z.iso.datetime().nullable().optional(),
          tags: list.optional(),
          notes: z.string().trim().max(5000).optional(),
        })
        .parse(raw);
      await owned("prospects", wid, id);
      if (Object.keys(changes).length)
        checked(
          await db
            .from("prospects")
            .update(changes)
            .eq("workspace_id", wid)
            .eq("id", id),
        );
      if (notes)
        checked(
          await db
            .from("prospect_notes")
            .insert({ workspace_id: wid, prospect_id: id, body: notes }),
        );
      return { id };
    }
    case "mark-sent": {
      const { id } = z.object({ id: uuid }).parse(raw);
      const proposal = await owned("proposals",wid,id);
      if (proposal.status !== "published") throw new HttpError(409,"Publish the proposal before marking it as sent.");
      const result=await db.rpc("mark_proposal_sent",{wid,pid:id});
      if(result.error?.code==="PGRST202") throw new HttpError(503,"Apply the lead workflow migration to enable reminders.");
      return { recorded: checked(result) };
    }
    case "quick-pitch":
      return startQuickPitch(w, raw);
    case "retry-pitch":
      return retryQuickPitch(w, raw);
    case "audit": {
      const b = auditInput.parse(raw);
      const pid =
        b.prospectId ||
        (await rpc("add_prospect", { wid, b: prospect.parse({ url: b.url }) }));
      if (b.prospectId && !(await owned("prospects",wid,b.prospectId)).url) throw new HttpError(409,"Add the business website before requesting an audit.");
      return rpc("queue_audit", { wid, pid });
    }
    case "bulk-audit": {
      if (w.plan !== "agency")
        throw new HttpError(
          402,
          "Bulk analysis requires Lifetime or Monthly access.",
        );
      const { ids } = z
        .object({ ids: z.array(uuid).min(1).max(60) })
        .parse(raw);
      return { jobs: await rpc("queue_bulk", { wid, ids }) };
    }
    case "redesign": {
      const { auditId, content } = z
        .object({ auditId: uuid, content: redesignSchema.partial().optional() })
        .parse(raw);
      const { audit, prospect: p } = await auditDetail(wid, auditId);
      if (!audit.result)
        throw new HttpError(
          409,
          "Complete the audit before generating a concept.",
        );
      const doc = redesignSchema.parse({
        ...makeRedesign({
          audit: audit.result,
          businessName: p.name,
          industry: p.industry,
          location: p.location,
          brandColor: audit.result.raw?.brandColor,
        }),
        ...content,
      });
      return {
        id: await rpc("save_redesign", { wid, aid: auditId, doc }),
        content: doc,
      };
    }
    case "proposal": {
      const { auditId, redesignId, template } = z
        .object({ auditId: uuid, redesignId: uuid.nullish(), template:z.enum(templates).optional() })
        .parse(raw);
      const [{ audit, prospect: p }, brand, design] = await Promise.all([
        auditDetail(wid, auditId),
        branding(wid),
        redesignId ? owned("redesign_projects", wid, redesignId) : null,
      ]);
      if (!audit.result)
        throw new HttpError(
          409,
          "Complete the audit before generating a proposal.",
        );
      const draft = makeProposal({
        audit: audit.result,
        businessName: p.name,
        agencyName: brand.name || w.name,
        redesign: design?.content,
        currency: brand.currency,
        bookingUrl: brand.booking_url,
        contactEmail: brand.contact_email,
        template,
      });
      if (template) await applyServiceTemplate(wid, template, draft.sections);
      return {
        id: await rpc("save_proposal", {
          wid,
          doc: {
            audit_id: auditId,
            redesign_id: redesignId,
            title: draft.title,
            currency: brand.currency,
          },
          parts: draft.sections,
        }),
      };
    }
    case "proposal-update": {
      const { sections: parts, ...doc } = proposalChanges.parse(raw);
      return {
        id: await rpc("save_proposal", { wid, doc, parts: parts || null }),
      };
    }
    case "duplicate": {
      const { id } = z.object({ id: uuid }).parse(raw);
      const d = await proposalDetail(wid, id);
      const p = await owned("proposals", wid, id);
      if (!p.audit_id)
        return {
          id: await rpc("save_new_site_proposal", {
            wid,
            pid: p.prospect_id,
            doc: { ...p, title: p.title + " (copy)" },
            parts: d.sections,
          }),
        };
      return {
        id: await rpc("save_proposal", {
          wid,
          doc: { ...p, id: null, title: p.title + " (copy)" },
          parts: d.sections,
        }),
      };
    }
    case "publish":
    case "revoke": {
      const { id } = z.object({ id: uuid }).parse(raw);
      return changeProposalLink(wid, id, action === "publish");
    }
    case "restore-share": {
      const { id, token } = z.object({ id: uuid, token: z.string().regex(/^[\w-]{43}$/) }).parse(raw);
      return restoreProposalLink(wid, id, token);
    }
    case "outreach": {
      const { auditId, format, tone, service: serviceType, length } = z
        .object({ auditId: uuid, format: textField, tone: textField,service:textField.optional(),length:z.enum(["Short","Standard","Detailed"]).optional() })
        .parse(raw);
      const { audit, prospect: p } = await auditDetail(wid, auditId);
      if (!audit.result) throw new HttpError(409, "Complete the audit first.");
      const body = makeOutreach({
        audit: audit.result,
        businessName: p.name,
        agencyName: w.name,
        format,
        tone,
        service:serviceType,
        length,
      });
      const row = checked(
        await db
          .from("outreach_drafts")
          .insert({ workspace_id: wid, audit_id: auditId, format, tone, body })
          .select("id")
          .single(),
      );
      return { ...row, body };
    }
    case "onboarding":
    case "settings": {
      const { name, ...prefs } = settings.parse(raw);
      checked(
        await db
          .from("workspaces")
          .update({
            name,
            preferences: { ...w.preferences, ...prefs },
            ...(action === "onboarding" ? { onboarded: true } : {}),
          })
          .eq("id", wid),
      );
      if (action === "onboarding")
        checked(
          await db
            .from("agency_branding")
            .update({ name, website: prefs.website, contact_email: w.email })
            .eq("workspace_id", wid),
        );
      return { saved: true };
    }
    case "branding": {
      const values = brandingSchema.parse(raw);
      checked(
        await db.from("agency_branding").update(values).eq("workspace_id", wid),
      );
      return { saved: true };
    }
    case "monitoring": {
      const { prospectId, intervalDays, active } = z
        .object({
          prospectId: uuid,
          intervalDays: z.number().int().min(1).max(90),
          active: z.boolean().default(true),
        })
        .parse(raw);
      return {
        id: await rpc("set_monitor", {
          wid,
          pid: prospectId,
          days: intervalDays,
          enabled: active,
        }),
      };
    }
    case "notifications": {
      const { id } = z.object({ id: uuid }).parse(raw);
      checked(
        await db
          .from("notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("workspace_id", wid)
          .eq("id", id),
      );
      return { saved: true };
    }
    case "checkout":
      return checkout(w, checkoutSchema.parse(raw));
    case "portal":
      return portal(w);
    case "discover":
      return discover(w, raw);
    case "watch-market":
      return watchMarket(w, raw);
    case "unwatch-market":
      return unwatchMarket(w, raw);
    case "save-opportunity":
      return saveOpportunity(w, raw);
    case "find-lead-website":
      return findLeadWebsite(w, raw);
    case "save-lead-website":
      return saveLeadWebsite(w, raw);
    case "unsave-opportunity":
      return unsaveOpportunity(w, raw);
    case "similar-opportunities":
      return similarOpportunities(w, raw);
    case "ad-evidence": {
      const v = z
        .object({
          prospectId: uuid,
          sourceUrl: urlField,
          evidence: z.string().trim().min(3).max(2000),
          confirmed: z.boolean(),
        })
        .parse(raw);
      return {
        id: await rpc("record_ad_evidence", {
          wid,
          pid: v.prospectId,
          link: v.sourceUrl,
          note: v.evidence,
          verified: v.confirmed,
        }),
      };
    }
    case "account-delete": {
      z.object({ confirmation: z.literal("DELETE") }).parse(raw);
      const subscription = required(
        await db
          .from("subscriptions")
          .select("subscription_id,status,customer_id")
          .eq("workspace_id", wid)
          .single(),
      );
      if (
        subscription.subscription_id &&
        !["canceled", "incomplete_expired"].includes(subscription.status)
      )
        await stripeClient().subscriptions.cancel(subscription.subscription_id);
      // Remove private media before deleting the workspace ownership record.
      for (const bucket of ["pitchaudit-media", "pitch-videos"]) {
        for (;;) {
          const files = checked(
            await db.storage.from(bucket).list(wid, { limit: 100 }),
          );
          if (!files?.length) break;
          checked(
            await db.storage
              .from(bucket)
              .remove(files.map((f) => wid + "/" + f.name)),
          );
        }
      }
      const auth = await authClient();
      await auth.auth.signOut({ scope: "global" });
      const { error } = await db.auth.admin.deleteUser(w.userId);
      if (error)
        throw new HttpError(
          502,
          "Account deletion could not finish. Sign in to retry.",
        );
      return { deleted: true };
    }
    default:
      throw new HttpError(404, "Unknown workspace action.");
  }
}

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { proposalDetail, owned } from "./records";
import { service } from "./session";
import type {SalesTerms} from "@/lib/sales/types";
export async function proposalPdf(wid: string, id: string) {
  const data = await proposalDetail(wid, id),
    pdf = await PDFDocument.create(),
    regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(String(data.proposal.title));
  let page = pdf.addPage([595, 842]),
    y = 780;
  const clean = (s: string) =>
    Array.from(s)
      .map((ch) => {
        try {
          regular.encodeText(ch);
          return ch;
        } catch {
          return " ";
        }
      })
      .join("");
  const write = (s: string, size: number, heading = false) => {
    const font = heading ? bold : regular;
    for (const p of clean(s).split(/\r?\n/)) {
      let line = "";
      const flush = () => {
        if (y < 64) {
          page = pdf.addPage([595, 842]);
          y = 780;
        }
        page.drawText(line, {
          x: 48,
          y,
          font,
          size,
          color: heading ? rgb(0.04, 0.24, 0.19) : rgb(0.12, 0.15, 0.18),
        });
        y -= size * 1.5;
        line = "";
      };
      for (const word of p.split(/\s+/)) {
        if (line && font.widthOfTextAtSize(line + " " + word, size) > 496)
          flush();
        for (const c of (line ? " " : "") + word) {
          if (font.widthOfTextAtSize(line + c, size) > 496) flush();
          line += c;
        }
      }
      flush();
    }
  };
  write(data.branding.name || "Project proposal", 13, true);
  y -= 10;
  write(String(data.proposal.title), 22, true);
  y -= 12;
  for (const part of data.sections.filter((v) => v.enabled)) {
    write(part.title, 14, true);
    write(part.body, 10);
    if (part.key === "pricing" && data.proposal.price != null)
      write(
        new Intl.NumberFormat("en", {
          style: "currency",
          currency: data.proposal.currency,
        }).format(data.proposal.price),
        11,
      );
    if (part.key === "timeline" && data.proposal.timeline)
      write(data.proposal.timeline, 11);
    const terms:SalesTerms|undefined=data.proposal.sales_terms;
    if(part.key==="pricing" && terms?.enabled){
      write(terms.terms,10);
      for(const pkg of terms.packages){
        write(pkg.name+" · "+new Intl.NumberFormat("en",{style:"currency",currency:data.proposal.currency}).format(pkg.price),11,true);
        write(pkg.scope,10);
      }
    }
    if (part.key === "screenshot" && data.screenshot) {
      const p = await owned("proposals", wid, id),
        a = await owned("website_audits", wid, p.audit_id);
      if (a.screenshot_path) {
        const { data: image } = await service()
          .storage.from("pitchaudit-media")
          .download(a.screenshot_path);
        if (image) {
          const jpg = await pdf.embedJpg(await image.arrayBuffer());
          const dim = jpg.scaleToFit(490, 270);
          if (y < dim.height + 70) {
            page = pdf.addPage([595, 842]);
            y = 780;
          }
          page.drawImage(jpg, {
            x: 48,
            y: y - dim.height,
            width: dim.width,
            height: dim.height,
          });
          y -= dim.height + 8;
        }
      }
    }
    y -= 10;
  }
  return new Response(new Uint8Array(await pdf.save()).buffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="proposal.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}

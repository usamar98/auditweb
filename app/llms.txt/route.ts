import { cases, toolsList } from "@/lib/marketing";
import { publicPages } from "@/lib/pages";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-static";

function link(path: string, title: string, description: string) {
  return `- [${title}](${siteUrl(path)}): ${description}`;
}

export function GET() {
  const pages = ["how-it-works", "examples", "features", "pricing", "tools"];
  const content = [
    "# SiteToPitch",
    "",
    "> SiteToPitch is a web application for agencies and freelance web designers. It helps them audit a prospect’s public website, prepare a redesign concept and share a client proposal.",
    "",
    "The examples use fictional businesses. The ROI calculator estimates outcomes from assumptions supplied by the visitor.",
    "",
    "## Product and examples",
    "",
    ...pages.map((page) =>
      link("/" + page, publicPages[page].title, publicPages[page].description),
    ),
    link(
      "/design",
      "Website Redesign Studio",
      "Interactive before-and-after homepage concepts.",
    ),
    "",
    "## Free tools",
    "",
    ...toolsList.map((tool) =>
      link("/tools/" + tool.slug, tool.title, tool.description),
    ),
    "",
    "## Agency and industry guides",
    "",
    ...cases.map((guide) =>
      link("/use-cases/" + guide.slug, guide.name, guide.intro),
    ),
    "",
    "## Support and policies",
    "",
    ...["contact", "privacy", "terms", "refund-policy"].map((page) =>
      link("/" + page, publicPages[page].title, publicPages[page].description),
    ),
    "",
  ].join("\n");
  return new Response(content, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

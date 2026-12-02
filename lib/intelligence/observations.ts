import { loadBuffer } from "cheerio";
import type { AuditRaw, Finding, Category } from "./types";

const patterns: [string, RegExp][] = [
  ["WordPress", /(?:wp-content|wp-includes)\//i],
  ["Shopify", /cdn\.shopify\.com|Shopify\.shop\b/i],
  ["WooCommerce", /(?:plugins\/woocommerce\/|woocommerce(?:-blocks)?\.min\.js)/i],
  ["Webflow", /data-wf-(?:site|page)|website-files\.com/i],
  ["Next.js", /\/_next\/static\//i],
  ["Nuxt", /\/_nuxt\/[\w.-]+\.(?:js|css)/i],
  ["Astro", /\/_astro\/[\w.-]+\.(?:js|css)/i],
  ["Wix", /wixstatic\.com|wix-code-sdk/i],
  ["Squarespace", /squarespace-cdn\.com|static\d*\.squarespace\.com/i],
  ["Google Tag Manager", /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]+/],
  [
    "Google Analytics",
    /google-analytics\.com\/(?:analytics\.js|g\/collect)|googletagmanager\.com\/gtag\/js\?id=G-/i,
  ],
  ["Google Ads tag", /(?:send_to|[?&]id=|config['"],\s*['"])\s*['"]?AW-\d+/i],
  [
    "Meta Pixel",
    /connect\.facebook\.net\/[^"'\s]+\/fbevents\.js|fbq\(\s*['"]init/i,
  ],
  ["Calendly", /calendly\.com\//i],
  [
    "Acuity Scheduling",
    /(?:acuityscheduling|as\.me)\.com|app\.acuityscheduling\.com/i,
  ],
  ["HubSpot", /js(?:-[a-z0-9]+)?\.hs-scripts\.com/i],
];
const trim = (s: string | undefined, max = 320) =>
  (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
export const actionPattern =
  /\b(?:get (?:a |an )?(?:quote|estimate)|book(?: now| online| an? | your | a )|schedule|request (?:a |an )?|contact us|call (?:us|now)|order (?:now|online)|shop now|reserve|sign up|start (?:your|a|free)|buy now)\b/i;
export function inspectHtml(bytes: Buffer, url: string) {
  const $ = loadBuffer(bytes);
  const base = new URL(url);
  const markup = $.html();
  const labels = new Set(
    $("label[for]")
      .map((_, label) => $(label).attr("for"))
      .get(),
  );
  const namedElements = new Set(
    $("[id]")
      .filter((_, el) => Boolean($(el).text().trim()))
      .map((_, el) => $(el).attr("id"))
      .get(),
  );
  const fields = $(
    "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]),textarea,select",
  );
  let unlabeledFields = 0;
  fields.each((_, field) => {
    const el = $(field);
    const labelledBy = el
      .attr("aria-labelledby")
      ?.split(/\s+/)
      .some((id) => namedElements.has(id));
    if (
      !(
        el.attr("aria-label")?.trim() ||
        labelledBy ||
        labels.has(el.attr("id") ?? "") ||
        el.closest("label").length ||
        el.attr("title")?.trim()
      )
    )
      unlabeledFields++;
  });
  const links = $("a[href]")
    .map((_, el) => ({
      href: $(el).attr("href") ?? "",
      text: trim($(el).text() + " " + ($(el).attr("aria-label") ?? "")),
    }))
    .get();
  const internal = new Set<string>();
  for (const link of links) {
    if (!link.href || /^\s*(?:#|javascript:|mailto:|tel:)/i.test(link.href))
      continue;
    try {
      const parsed = new URL(link.href, base);
      parsed.hash = "";
      if (
        parsed.origin === base.origin &&
        parsed.href !== base.href &&
        !/\.(?:zip|pdf|mp4|docx?)$/i.test(parsed.pathname)
      )
        internal.add(parsed.href);
    } catch {
      /* Ignore malformed public markup. */
    }
  }
  const sourceStrings = $("script,link,meta,html,iframe,a[href]")
    .map((_, el) => {
      const n = $(el);
      return [
        n.attr("src"),
        n.attr("href"),
        n.attr("content"),
        n.attr("data-wf-site") ? "data-wf-site" : "",
        el.tagName === "script" ? n.text() : "",
      ]
        .filter(Boolean)
        .join(" ");
    })
    .get()
    .join("\n");
  const technologies = patterns.flatMap(([name, re]) => {
    const match = sourceStrings.match(re);
    return match ? [{ name, evidence: trim(match[0], 100), confidence: "medium" as const }] : [];
  });
  const actionTexts = $("a,button,input[type=submit]")
    .map((_, el) =>
      trim(
        $(el).text() +
          " " +
          ($(el).attr("aria-label") ?? "") +
          " " +
          ($(el).attr("value") ?? ""),
      ),
    )
    .get();
  const themeColor = $('meta[name="theme-color"]').first().attr("content")?.trim();
  const raw: AuditRaw = {
    servicePageCount: [...internal].filter(link=>/\/(?:services?|solutions|treatments)\/[^/?#]+/i.test(new URL(link).pathname)).length,
    localBusinessMarkup: /["']@type["']\s*:\s*["'](?:LocalBusiness|HomeAndConstructionBusiness|Dentist|Restaurant|Store|Plumber|RoofingContractor|HVACBusiness)["']/i.test($('script[type="application/ld+json"]').map((_,el)=>$(el).text()).get().join(" ")),
    brandColor: themeColor && /^#[\da-f]{6}$/i.test(themeColor) ? themeColor : undefined,
    title: trim($("title").first().text()),
    description: trim(
      $('meta[name="description" i]').first().attr("content"),
      600,
    ),
    canonical: trim($('link[rel~="canonical" i]').first().attr("href"), 1000),
    pageRobots: trim($('meta[name="robots" i]').first().attr("content")),
    openGraph: $('meta[property="og:title" i]').length > 0,
    structuredData:
      $('script[type="application/ld+json"],[itemscope],[typeof]').length > 0,
    headings: $("h1,h2,h3,h4,h5,h6")
      .slice(0, 80)
      .map((_, el) => ({
        level: Number(el.tagName.slice(1)),
        text: trim($(el).text()),
      }))
      .get(),
    images: { total: $("img").length, missingAlt: $("img:not([alt])").length },
    forms: {
      total: $("form").length,
      unlabeledFields,
      requiredFields: fields.filter("[required]").length,
    },
    links: {
      internal: internal.size,
      phone: links.some((l) => /^tel:/i.test(l.href)),
      email: links.some((l) => /^mailto:/i.test(l.href)),
      booking: links.some((l) =>
        /calendly\.com|acuityscheduling\.com|\b(?:book|schedule|reserve)\b/i.test(
          l.href + " " + l.text,
        ),
      ),
      quote: actionTexts.some((s) => /\b(?:quote|estimate)\b/i.test(s)),
      actions: actionTexts.filter((s) => actionPattern.test(s)).length,
      navigation: $('nav,[role="navigation"]').length > 0,
    },
    trustContent: /\b(?:testimonials|reviews|case studies)\b/i.test(
      $("body").text(),
    ),
    mixedContent:
      base.protocol === "https:"
        ? $("[src],link[href]").filter((_, el) =>
            /^http:\/\//i.test($(el).attr("src") ?? $(el).attr("href") ?? ""),
          ).length
        : 0,
    viewport: $('meta[name="viewport" i]').length > 0,
    technologyEvidence: technologies,
    robots: "Not checked",
    sitemap: "Not checked",
    checkedLinks: [],
    performance: { mobile: null, desktop: null },
    rendered: null,
  };
  const imageSamples = new Set<string>();
  $("img[src]")
    .slice(0, 12)
    .each((_, img) => {
      try {
        const sample = new URL($(img).attr("src") ?? "", base);
        if (sample.origin === base.origin && sample.href !== base.href)
          imageSamples.add(sample.href);
      } catch {
        /* Skip malformed image references. */
      }
    });
  raw.htmlBytes = bytes.length;
  return {
    raw,
    internal: [...internal].slice(0, 3),
    imageSamples: [...imageSamples].slice(0, 2),
    markup,
  };
}
export function deriveFindings(raw: AuditRaw, url: string) {
  const results: Finding[] = [];
  function add(
    test: boolean,
    id: string,
    title: string,
    category: Category,
    severity: Finding["severity"],
    evidence: string,
    explanation: string,
    recommendation: string,
    service: string,
    confidence: Finding["confidence"] = "high",
  ) {
    if (test)
      results.push({
        id,
        title,
        category,
        severity,
        evidence,
        pageUrl: url,
        explanation,
        recommendation,
        service,
        confidence,
        source: "observed",
      });
  }
  add(raw.localBusinessMarkup===false && raw.links.phone && raw.links.quote,"local-business",
    "Local business details could be clearer to search engines","SEO","low",
    "The page contains a phone link and a quote action. A recognized LocalBusiness JSON-LD type was not observed.",
    "Explicit business information can help search engines interpret a local service page.",
    "Review the business identity and location, then add accurate structured data where applicable.","Local SEO","medium");
  add(
    !raw.title,
    "title",
    "The page has no readable title",
    "SEO",
    "high",
    "The fetched HTML contained no nonempty title.",
    "A descriptive title helps people identify the page in search and browser tabs.",
    "Write a distinct title that names the business and its main service.",
    "Technical SEO",
  );
  add(
    !raw.description,
    "description",
    "Search description needs attention",
    "SEO",
    "medium",
    "No nonempty meta description appeared in the HTML.",
    "Search engines may choose their own snippet without a description.",
    "Write a concise description of this page and its intended audience.",
    "Technical SEO",
  );
  add(
    raw.headings.every((h) => h.level !== 1 || !h.text),
    "heading",
    "Primary heading was not found",
    "SEO",
    "medium",
    "No nonempty H1 appeared in the collected headings.",
    "A primary heading helps readers understand the page hierarchy.",
    "Add a descriptive main heading.",
    "Content strategy",
  );
  add(
    !raw.canonical,
    "canonical",
    "Canonical link was not observed",
    "SEO",
    "low",
    "No canonical link appeared in the fetched HTML.",
    "A canonical link clarifies the preferred URL when pages have similar versions.",
    "Check duplicate URL variants and set the preferred canonical.",
    "Technical SEO",
  );
  add(
    !raw.openGraph,
    "social-preview",
    "Social preview title was not observed",
    "SEO",
    "low",
    "The page had no og:title metadata.",
    "Shared links can use a fallback title.",
    "Define and review the page’s social preview.",
    "Technical SEO",
  );
  const skippedLevel = raw.headings.find(
    (h, i, all) => i > 0 && h.level > all[i - 1].level + 1,
  );
  add(
    Boolean(skippedLevel),
    "heading-order",
    "The heading sequence skips a level",
    "Accessibility",
    "low",
    "The heading structure skips directly to H" +
      (skippedLevel?.level ?? 0) +
      ".",
    "Skipped levels can make page structure harder to follow with assistive technology.",
    "Review the heading sequence in the context of the page sections.",
    "Accessibility review",
  );
  add(
    /\bnoindex\b/i.test(raw.pageRobots),
    "noindex",
    "The page requests search exclusion",
    "SEO",
    "high",
    "The robots meta directive includes noindex.",
    "Search engines may exclude this page when they honor the directive.",
    "Confirm that search exclusion is intentional.",
    "Technical SEO",
  );
  add(
    !raw.links.actions,
    "primary-action",
    "Primary action needs review",
    "Conversion",
    "medium",
    "No recognized action phrase appeared in scanned link and button labels.",
    "Visitors may need a clearer route to the next step.",
    "Review the visible page and test one specific service inquiry CTA.",
    "Conversion optimization",
    "medium",
  );
  add(
    !raw.links.phone &&
      !raw.links.email &&
      !raw.forms.total &&
      !raw.links.booking,
    "contact",
    "Direct contact path was not observed",
    "Conversion",
    "medium",
    "The HTML had no phone or email link, form, or recognized booking link.",
    "A visitor may have to navigate away to make an inquiry.",
    "Check the full customer journey and add a clear inquiry route where appropriate.",
    "Lead capture",
    "medium",
  );
  add(
    raw.forms.requiredFields >= 7,
    "form-fields",
    "Review the number of required fields",
    "Conversion",
    "low",
    raw.forms.requiredFields +
      " required fields were observed across the page.",
    "Lengthy forms can require more effort before an inquiry is submitted.",
    "Review the fields in each form and keep the first step short.",
    "Conversion optimization",
    "medium",
  );
  add(
    raw.images.missingAlt > 0,
    "alt",
    "Image descriptions need review",
    "Accessibility",
    "medium",
    raw.images.missingAlt + " image elements lacked an alt attribute.",
    "Assistive tools need appropriate descriptions or decorative markers.",
    "Describe informative images and mark decorative images with empty alt text.",
    "Accessibility review",
  );
  add(
    raw.forms.unlabeledFields > 0,
    "labels",
    "Form fields lack detected labels",
    "Accessibility",
    "high",
    raw.forms.unlabeledFields +
      " controls had no detected label or accessible name.",
    "People using assistive technology may struggle to identify inputs.",
    "Associate each input with a meaningful label and test the form.",
    "Accessibility review",
  );
  add(
    !raw.viewport,
    "viewport",
    "Mobile viewport was not declared",
    "Conversion",
    "medium",
    "No viewport meta element appeared in the HTML.",
    "Mobile browsers may use a desktop-sized layout viewport.",
    "Configure and test a responsive mobile viewport.",
    "Responsive web design",
  );
  add(
    raw.mixedContent > 0,
    "mixed",
    "HTTP resource references were observed",
    "Security",
    "medium",
    raw.mixedContent + " resource references used HTTP on an HTTPS page.",
    "Browsers may block or upgrade these requests.",
    "Serve referenced resources using HTTPS.",
    "Website maintenance",
  );
  add(
    url.startsWith("http:"),
    "http",
    "Page was delivered over HTTP",
    "Security",
    "high",
    "The final page address used HTTP.",
    "HTTP does not authenticate the website connection or encrypt its contents.",
    "Enable HTTPS and redirect HTTP traffic.",
    "Website maintenance",
  );
  const broken = raw.checkedLinks.filter((l) => [404, 410].includes(l.status));
  add(
    broken.length > 0,
    "broken",
    "Internal destinations need repair",
    "SEO",
    "medium",
    broken.map((l) => l.status + " " + l.url).join("\n"),
    "People following these links may reach an unavailable page.",
    "Update or remove links to the recorded destinations.",
    "Website maintenance",
  );
  add(
    raw.rendered?.horizontalOverflow === true,
    "overflow",
    "The mobile preview overflows horizontally",
    "Conversion",
    "high",
    "The captured layout exceeded its " +
      (raw.rendered?.width ?? 0) +
      "px viewport.",
    "Content may require horizontal scrolling on small screens.",
    "Inspect the overflowing elements at the measured viewport.",
    "Responsive web design",
  );
  add(
    raw.rendered?.visiblePrimaryAction === false,
    "first-screen-cta",
    "No recognized action appeared in the first mobile screen",
    "Conversion",
    "medium",
    "The mobile capture found no visible contact, booking or purchase label in the initial viewport.",
    "A visitor may need to scroll to find an action.",
    "Review CTA placement using the original mobile page and the recorded screenshot.",
    "Conversion optimization",
    "medium",
  );
  const large = (raw.sampledImages ?? []).filter(
    (img) => img.declaredBytes > 512_000,
  );
  add(
    large.length > 0,
    "large-image",
    "A sampled image exceeds 500 KB",
    "Performance",
    "medium",
    large
      .map((img) => img.url + " declared " + img.declaredBytes + " bytes")
      .join("\n"),
    "Large image downloads may delay the initial page experience.",
    "Check display dimensions and deliver an appropriately sized, compressed image.",
    "Performance optimization",
  );
  add(
    (raw.htmlBytes ?? 0) > 300000,
    "large-html",
    "The HTML response exceeds 300 KB",
    "Performance",
    "low",
    "The returned HTML was " + raw.htmlBytes + " bytes with identity encoding.",
    "A large document can add parsing work before visitors can interact.",
    "Review inline assets, repeated markup and document size.",
    "Performance optimization",
  );
  for (const device of ["mobile", "desktop"] as const) {
    const snapshot = raw.performance[device];
    if (snapshot?.score != null)
      add(
        snapshot.score < 70,
        "speed-" + device,
        "Review " + device + " loading performance",
        "Performance",
        snapshot.score < 50 ? "high" : "medium",
        "PageSpeed Insights measured a " +
          device +
          " Lighthouse performance score of " +
          snapshot.score +
          "/100.",
        "Loading delays may interrupt the path to an inquiry.",
        "Investigate the measured bottlenecks in a fresh performance trace.",
        "Performance optimization",
      );
  }
  return results;
}

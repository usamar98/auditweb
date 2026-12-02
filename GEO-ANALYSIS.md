# SiteToPitch search visibility

SiteToPitch helps web designers and agencies turn a prospect’s website audit into a redesign proposal. The public site uses `https://sitetopitch.com` as its preferred origin.

## What changed and how to check it

On December 2, 2026, all 22 sitemap entries and the canonical tags on all 22 corresponding production pages pointed to `http://localhost:3000`. The homepage social image and the sitemap address in robots.txt also used localhost. The apex, www and previous Vercel hostname each served the same pages directly.

| What to check | Expected result on the production release |
| --- | --- |
| Public pages in the sitemap | Every entry opens directly on the apex. Its canonical and Open Graph URL match its own address. Each page has a distinct title, description and main heading. |
| Alternate domains | Public pages on `www.sitetopitch.com` and `auditweb-snowy.vercel.app` permanently redirect to the corresponding apex page with query parameters preserved. Existing authentication callbacks, workspace routes and webhooks can finish on their original host. |
| Product identity | SiteToPitch appears in the visible brand, search titles, social previews and homepage structured data. The pricing offer in that data comes from the same schedule as the visible pricing. |
| Answers about the product | The homepage describes the workflow and the free audit. The workflow guide links to a fictional roofing proposal that shows the observation, suggested change and how the owner would review it. Tools and use cases are reachable through HTML links. [Agency guide](https://sitetopitch.com/how-it-works) · [Worked example](https://sitetopitch.com/examples#roofing-proposal) |
| Private content | Public discovery excludes account pages, workspaces, APIs and tokenized proposals. Shared proposals carry a noindex directive. |

From the repository root, install dependencies and run `node scripts/check-public-seo.mjs` to check the deployed pages from their HTTP responses. To check a local production build, pass its origin as the first argument. The check follows ordinary links from the homepage and reports a failure if an indexable page has no path from home. [Verification script](scripts/check-public-seo.mjs)

## Verify discovery after the domain move

1. Add the **Domain** property `sitetopitch.com` in Google Search Console. Complete the DNS verification Google provides. For a **URL-prefix** property using the HTML-tag method, the app accepts the tag’s content value in `GOOGLE_SITE_VERIFICATION` at build time. [Verify site ownership](https://support.google.com/webmasters/answer/9008080)
2. Submit `https://sitetopitch.com/sitemap.xml` under **Sitemaps**. Inspect the homepage, the free website audit tool and the worked-example page. Compare the user-declared and Google-selected canonical after crawling. [Sitemap submission](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
3. In **Performance → Search results**, review impressions, clicks, and the queries that reached each page. Separate searches for the brand from searches such as “website audit tool for web designers” and “website redesign proposal example.” These are target topics, not measured search volumes.

Google’s AI search features use the same foundational eligibility requirements as ordinary Search. Indexing, rankings and citations require observations from the search platforms after release. The release check measures whether the public content and URLs are accessible and consistent. [Google guidance for AI features](https://developers.google.com/search/docs/appearance/ai-features)

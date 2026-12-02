import { TrackerConfig } from "@/components/tracker-config";
import Link from "next/link";
import { Header, Footer } from "./marketing-shell";
import { Faq, FinalCta, Workflow } from "./marketing-content";
import { Pricing } from "./offer-cards";
import {
  formatOfferPrice,
  MONTHLY_PACKAGE_ALLOWANCE,
  type OfferId,
} from "@/lib/pricing";
import { ExampleGallery } from "./opportunity-demo";
import { ContactForm } from "./free-tools";
import { policies, publicPages } from "@/lib/pages";
import { cases, toolsList } from "@/lib/marketing";
import { Gauge, Calculator, SearchCheck, PanelsTopLeft } from "lucide-react";
export function PublicFrame({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="marketing">
      <Header />
      <main className="inner-main">
        <div className="inner-hero">
          <div className="frame">
            <div className="section-label">
              <span />
              {label}
            </div>
            <h1>
              {title}
              <em>.</em>
            </h1>
            <p>{description}</p>
          </div>
        </div>
        <div className="frame inner-body">{children}</div>
      </main>
      <Footer privacy={<TrackerConfig />} />
    </div>
  );
}
export function ToolCards() {
  const icons = [SearchCheck, Gauge, PanelsTopLeft, Calculator];
  return (
    <div className="tools-grid">
      {toolsList.map((t, i) => {
        const Icon = icons[i];
        return (
          <Link
            href={"/tools/" + t.slug}
            key={t.slug}
            className="resource-card"
          >
            <Icon />
            <h3>{t.title}</h3>
            <p>{t.description}</p>
            <span className="text-action">Open tool</span>
          </Link>
        );
      })}
    </div>
  );
}

function ProposalGuide() {
  return (
    <article className="article-copy">
      <h2>What goes into a website redesign proposal?</h2>
      <p>
        A redesign proposal connects a problem on the prospect’s website to work
        your agency can quote. Include the page evidence, the change you
        recommend, the deliverables, the price, the timeline and the decision
        you need from the client.
      </p>
      <ol className="proposal-guide">
        <li>
          <h3>Document one customer task</h3>
          <p>
            Choose an action the business wants visitors to take, such as
            requesting an estimate. Open the service page on a phone, follow the
            path yourself and record the URL and what you see.
          </p>
        </li>
        <li>
          <h3>Show the change in context</h3>
          <p>
            Place the current page beside a concept that addresses the finding.
            If visitors have to hunt for the estimate form, show where the new
            link would sit and where it would take them.
          </p>
        </li>
        <li>
          <h3>Quote a defined piece of work</h3>
          <p>
            Name the pages and components you’ll change, who supplies the copy
            and how the client will check the result. Add your price and
            delivery schedule once both sides agree on those details.
          </p>
        </li>
        <li>
          <h3>Give the client a decision to make</h3>
          <p>
            Ask the owner to approve the scope or book a review. In SiteToPitch,
            publish the proposal and send the share link with your question. You
            can revoke the link when the review is over.
          </p>
        </li>
      </ol>
      <Link className="pa-btn pa-btn-primary" href="/examples#roofing-proposal">
        Read the roofing redesign proposal example
      </Link>
    </article>
  );
}

function RoofingProposalExample() {
  return (
    <article className="article-copy subsection" id="roofing-proposal">
      <h2>Website redesign proposal example for a roofing company</h2>
      <p>
        In this fictional Lone Star Roofing audit, the first screen of the
        mobile service page explains the work but has no link to request an
        estimate. An agency can use that observation to propose a change to one
        page before discussing a site-wide redesign.
      </p>
      <h3>What would the agency propose?</h3>
      <blockquote className="proposal-excerpt">
        <p>
          “On a phone, a homeowner can read about your roofing services before
          they see how to get an estimate. We propose adding a ‘Request an
          estimate’ link beside the service headline and connecting it to your
          inquiry form.”
        </p>
      </blockquote>
      <h3>How would the client review the work?</h3>
      <p>
        The example scope covers the mobile service-page header, the link to the
        existing form and a test submission. Ask the owner to open the page on a
        phone, tap the link and confirm that the test request reaches the team.
        To evaluate the change after launch, agree on how to count estimate
        submissions and record a baseline before the edit.
      </p>
      <Link href="/how-it-works" className="text-action">
        Write a proposal from your own audit
      </Link>
    </article>
  );
}

export function PublicPage({
  slug,
  view,
  initialOffer,
}: {
  slug: string;
  view?: string;
  initialOffer?: OfferId;
}) {
  const page = publicPages[slug];
  return (
    <PublicFrame
      label={policies[slug] ? "Legal" : slug.replaceAll("-", " ")}
      {...page}
    >
      {slug === "pricing" && (
        <>
          <h2>Compare paid plans</h2>
          <Pricing initial={initialOffer} />
          <div className="subsection">
            <h2>SiteToPitch pricing questions</h2>
            <Faq
              items={[
                [
                  "Will my lifetime purchase turn into a subscription?",
                  `Your one-time ${formatOfferPrice("lifetime")} payment keeps lifetime access after the offer closes. New customers can subscribe for ${formatOfferPrice("monthly")} per month starting December 17, 2026.`,
                ],
                [
                  "What counts as a sales package?",
                  `One package covers an audit, redesign concept and proposal for one prospect. Both paid offers include ${MONTHLY_PACKAGE_ALLOWANCE} packages per month. Your billing page shows your remaining allowance.`,
                ],
                [
                  "Can I share a proposal from the free workspace?",
                  "Yes. The free workspace includes three prospects and one limited audit. You can build a concept from that audit and publish a SiteToPitch-branded proposal link. Paid workspaces also include agency branding and PDF export.",
                ],
              ]}
            />
          </div>
        </>
      )}
      {slug === "features" && (
        <>
          <h2>What can an agency do with SiteToPitch?</h2>
          <Workflow />
          <section className="article-copy subsection">
            <h2>How does SiteToPitch score an opportunity?</h2>
            <p>
              SiteToPitch scores a prospect out of 100 to help agencies decide
              which website to review first. Website improvement needs and
              conversion issues each contribute up to 25 points. Commercial
              signals and fit with your agency’s services each contribute up to
              20. The remaining 10 reflect the evidence behind the findings.
            </p>
            <p>
              Open the breakdown before choosing what to pitch. A detected
              advertising tag counts as a technology signal. Confirming that a
              company is running ads requires separate, dated evidence.
            </p>
          </section>
          <div className="subsection">
            <h2>Website audit guides by service and industry</h2>
            <div className="use-links">
              {cases.map((c) => (
                <Link key={c.slug} href={"/use-cases/" + c.slug}>
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
          <section className="subsection">
            <h2>Try the free website tools</h2>
            <ToolCards />
          </section>
        </>
      )}
      {slug === "how-it-works" && <ProposalGuide />}
      {slug === "examples" && (
        <>
          <h2>Explore sample audits by business</h2>
          <ExampleGallery initialView={view} />
          <RoofingProposalExample />
        </>
      )}
      {slug === "tools" && (
        <>
          <h2>Which tool fits your client’s question?</h2>
          <ToolCards />
        </>
      )}
      {slug === "contact" && <ContactForm />}
      {policies[slug] && (
        <div className="article-copy">
          {policies[slug].map(([h, p]) => (
            <section key={h}>
              <h2>{h}</h2>
              <p>{p}</p>
            </section>
          ))}
          <Link href="/contact" className="text-action">
            Contact SiteToPitch
          </Link>
        </div>
      )}
      {["features", "how-it-works", "tools", "examples"].includes(slug) && (
        <div className="subsection">
          <FinalCta />
        </div>
      )}
    </PublicFrame>
  );
}

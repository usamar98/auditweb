import { TrackerConfig } from "@/components/tracker-config";
import Link from "next/link";
import { Header, Footer } from "./marketing-shell";
import { Faq, FinalCta, Workflow } from "./marketing-content";
import { Pricing } from "./offer-cards";
import { formatOfferPrice, type OfferId } from "@/lib/pricing";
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
          <Pricing initial={initialOffer} />
          <div className="subsection">
            <h2>Plan questions</h2>
            <Faq
              items={[
                [
                  "Will my lifetime purchase turn into a subscription?",
                  `Your one-time ${formatOfferPrice("lifetime")} payment keeps lifetime access after the offer closes. New customers can subscribe for ${formatOfferPrice("monthly")} per month starting December 17, 2026.`,
                ],
                [
                  "What counts as a sales package?",
                  "One package covers an audit, redesign concept and proposal for one prospect. Both offers include 60 packages per month. Your billing page shows your remaining allowance.",
                ],
                [
                  "What happens after payment?",
                  "Your billing status updates after Stripe confirms the payment with the server.",
                ],
              ]}
            />
          </div>
        </>
      )}
      {slug === "features" && (
        <>
          <Workflow />
          <div className="subsection">
            <h2>Built around your agency’s work.</h2>
            <div className="use-links">
              {cases.map((c) => (
                <Link key={c.slug} href={"/use-cases/" + c.slug}>
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
          <ToolCards />
        </>
      )}
      {slug === "how-it-works" && (
        <>
          <Workflow />
          <div className="article-copy">
            <h2>Start with a service you can deliver.</h2>
            <p>
              Tell PitchAudit your target industries, locations and services
              during onboarding. Paste a prospect URL or import your list to
              create a working pipeline.
            </p>
            <h3>Read the evidence together</h3>
            <p>
              Each audit records its source page, observation and confidence.
              Use the score breakdown to choose the strongest opportunity and
              review the suggested action.
            </p>
            <h3>Turn a finding into a proposal</h3>
            <p>
              Edit a redesign concept, define the scope, add pricing, then
              publish a revocable share link for your prospect.
            </p>
            <Link className="pa-btn pa-btn-primary" href="/examples">
              Explore a sample report
            </Link>
          </div>
        </>
      )}
      {slug === "examples" && <ExampleGallery initialView={view} />}
      {slug === "tools" && <ToolCards />}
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
            Contact PitchAudit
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

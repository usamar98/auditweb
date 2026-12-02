import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ReviewRequestForm } from "@/components/workspace/review-request-form";
import { publicReviewBrand } from "@/lib/server/discovery-intake";
import "../../workspace.css";
import "@/components/workspace/review-intake.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Request a website review",
  description: "Ask an agency to review your business website.",
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const agency = await publicReviewBrand(token);
  if (!agency) notFound();
  return (
    <main className="wk-auth review-intake-page">
      <section
        className="wk-auth-card"
        style={{ borderTop: "4px solid " + agency.color }}
      >
        <div className="review-intake-brand">
          {agency.logo && (
            <Image
              src={agency.logo}
              alt=""
              width={44}
              height={44}
              unoptimized
            />
          )}
          <strong>{agency.name}</strong>
        </div>
        <h1>Request a website review</h1>
        <p>Send your business website to {agency.name} for a review.</p>
        <ReviewRequestForm agency={agency.name} token={token} />
      </section>
    </main>
  );
}

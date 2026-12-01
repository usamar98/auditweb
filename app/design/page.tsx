import type { Metadata } from "next";
import { Header, Footer } from "@/components/marketing-shell";
import { DesignShowcase } from "@/components/design-showcase";
import { TrackerConfig } from "@/components/tracker-config";
import "./design.css";

export const metadata: Metadata = {
  title: "Website Redesign Studio",
  description:
    "Explore interactive before-and-after homepage concepts and build an evidence-led website redesign for a client proposal.",
  alternates: { canonical: "/design" },
};
export default function DesignPage() {
  return (
    <>
      <Header />
      <DesignShowcase />
      <Footer privacy={<TrackerConfig />} />
    </>
  );
}

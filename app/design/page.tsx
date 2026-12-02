import { publicMetadata } from "@/lib/seo";
import { PageSchema } from "@/components/page-schema";
import { Header, Footer } from "@/components/marketing-shell";
import { DesignShowcase } from "@/components/design-showcase";
import { TrackerConfig } from "@/components/tracker-config";
import "./design.css";

const title = "Website Redesign Studio";
const description =
  "Compare before-and-after homepage concepts for service businesses. See how a redesign can address audit findings and give a client proposal a concrete example.";
export const metadata = publicMetadata("/design", title, description);
export default function DesignPage() {
  return (
    <>
      <PageSchema path="/design" title={title} description={description} />
      <Header />
      <DesignShowcase />
      <Footer privacy={<TrackerConfig />} />
    </>
  );
}

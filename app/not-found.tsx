import Link from "next/link";
import { Brand } from "@/components/brand";
export default function NotFound() {
  return (
    <main className="frame inner-body">
      <Link href="/">
        <Brand />
      </Link>
      <div className="article-copy">
        <h2>Page unavailable</h2>
        <p>
          This address may have changed, or the shared proposal may have been
          revoked.
        </p>
        <Link href="/" className="pa-btn pa-btn-primary">
          Back to SiteToPitch
        </Link>
      </div>
    </main>
  );
}

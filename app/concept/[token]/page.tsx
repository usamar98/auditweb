import { notFound } from "next/navigation";
import { ConceptPreview } from "@/components/workspace/studio";
import { hashToken } from "@/lib/server/http";
import { checked, service } from "@/lib/server/session";
import "../../workspace.css";
export const metadata = {
  title: "Proposed website concept",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export const dynamic = "force-dynamic";
export default async function SharedConcept({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!/^[\w-]{43}$/.test(token)) notFound();
  const row = checked(
    await service()
      .from("redesign_projects")
      .select("title,content")
      .eq("preview_token_hash", hashToken(token))
      .maybeSingle(),
  );
  if (!row) notFound();
  return (
    <main className="wk-public">
      <article className="wk-document">
        <h1>{row.title}</h1>
        <p>Proposed website design for review.</p>
        <ConceptPreview content={row.content} />
      </article>
    </main>
  );
}

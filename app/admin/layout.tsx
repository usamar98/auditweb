import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/server/session";
import "../workspace.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Administration | PitchAudit",
  robots: { index: false, follow: false },
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await getAdmin())) notFound();
  return children;
}

import { AuthPage } from "@/components/workspace/auth";
import "../workspace.css";
export const metadata = {
  title: "login | PitchAudit",
  robots: { index: false, follow: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <AuthPage mode="login" callbackError={"error" in (await searchParams)} />
  );
}

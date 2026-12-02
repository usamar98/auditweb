import { AuthPage } from "@/components/workspace/auth";
import "../workspace.css";
export const metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <AuthPage mode="forgot" />;
}

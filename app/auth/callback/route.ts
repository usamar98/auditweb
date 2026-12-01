import { NextResponse } from "next/server";
import { authClient } from "@/lib/server/session";
export async function GET(request: Request) {
  const url = new URL(request.url),
    code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const target = ["/dashboard", "/onboarding", "/reset-password"].includes(
    next || "",
  )
    ? next!
    : "/dashboard";
  if (code) {
    const auth = await authClient();
    const { error } = await auth.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(target, url.origin));
  }
  return NextResponse.redirect(
    new URL("/login?error=verification", url.origin),
  );
}

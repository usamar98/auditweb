import { NextResponse } from "next/server";
import { authClient } from "@/lib/server/session";
export async function GET(request: Request) {
  const url = new URL(request.url),
    token = url.searchParams.get("token_hash"),
    type = url.searchParams.get("type");
  if (token && (type === "signup" || type === "email" || type === "recovery")) {
    const auth = await authClient();
    const { error } = await auth.auth.verifyOtp({ token_hash: token, type });
    if (!error)
      return NextResponse.redirect(
        new URL(
          type === "recovery" ? "/reset-password" : "/onboarding",
          url.origin,
        ),
      );
  }
  return NextResponse.redirect(
    new URL("/login?error=verification", url.origin),
  );
}

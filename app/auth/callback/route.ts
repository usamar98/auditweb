import { NextResponse } from "next/server";
import { authClient } from "@/lib/server/session";
import {
  offerPath,
  purchaseIntent,
} from "@/components/workspace/offer-selection";
export async function GET(request: Request) {
  const url = new URL(request.url),
    code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const intent = purchaseIntent(
    url.searchParams.get("offer"),
    url.searchParams.get("plan"),
  );
  const target = ["/dashboard", "/onboarding", "/reset-password"].includes(
    next || "",
  )
    ? next!
    : "/dashboard";
  if (code) {
    const auth = await authClient();
    const { error } = await auth.auth.exchangeCodeForSession(code);
    if (!error) {
      const path =
        target === "/reset-password"
          ? target
          : offerPath(intent ? "/onboarding" : target, intent);
      return NextResponse.redirect(new URL(path, url.origin));
    }
  }
  const failure = new URL(offerPath("/login", intent), url.origin);
  failure.searchParams.set("error", "verification");
  return NextResponse.redirect(failure);
}

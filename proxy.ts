import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { purchaseIntent } from "@/components/workspace/offer-selection";
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  function forward() {
    const headers = new Headers(request.headers);
    headers.delete("x-pitchaudit-billing-offer");
    if (request.nextUrl.pathname === "/dashboard/billing") {
      const q = request.nextUrl.searchParams;
      const intent = purchaseIntent(q.get("offer"), q.get("plan"));
      if (intent) headers.set("x-pitchaudit-billing-offer", intent);
    }
    return NextResponse.next({ request: { headers } });
  }
  let res = forward();
  if (!url || !key) return res;
  const auth = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values) {
        for (const { name, value } of values) request.cookies.set(name, value);
        res = forward();
        for (const { name, value, options } of values)
          res.cookies.set(name, value, options);
      },
    },
  });
  await auth.auth.getClaims();
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/admin/:path*",
    "/onboarding",
    "/reset-password",
    "/api/workspace/:path*",
    "/api/admin/:path*",
  ],
};

import { adLocationOptions } from "@/lib/agency/ad-location";
import { handle, HttpError, ok } from "@/lib/server/http";
import { authClient } from "@/lib/server/session";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await authClient();
    const { data, error } = await auth.auth.getClaims();
    if (error || !data?.claims.sub)
      throw new HttpError(401, "Sign in to search for a location.");
    const params = new URL(request.url).searchParams;
    return ok({
      items: await adLocationOptions(
        params.get("q") ?? "",
        params.get("country") ?? "",
      ),
    });
  });
}

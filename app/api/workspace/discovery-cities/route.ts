import { discoveryCityOptions } from "@/lib/server/discovery-city-options";
import { handle, HttpError, ok } from "@/lib/server/http";
import { authClient } from "@/lib/server/session";

export async function GET(request: Request) {
  return handle(async () => {
    const auth = await authClient();
    const { data, error } = await auth.auth.getClaims();
    if (error || !data?.claims.sub)
      throw new HttpError(401, "Sign in to search for cities.");
    const params = new URL(request.url).searchParams;
    const cities = await discoveryCityOptions(
      params.get("q") || "",
      params.get("country") || "",
      true,
    );
    return ok({ cities });
  });
}

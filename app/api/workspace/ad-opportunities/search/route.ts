import { body, handle, ok, sameOrigin } from "@/lib/server/http";
import { requireWorkspace } from "@/lib/server/session";
import { adSearchAccess, discoverAdvertisers } from "@/lib/server/ad-search";

export const maxDuration = 120;
export const GET = () =>
  handle(async () => ok(await adSearchAccess((await requireWorkspace()).id)));
export const POST = (request: Request) =>
  handle(async () => {
    sameOrigin(request);
    const workspace = await requireWorkspace();
    return ok(await discoverAdvertisers(workspace, await body(request, 4096)));
  });

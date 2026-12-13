import { discoverBuyers } from "@/lib/server/discovery-buyers";
import { handle, ok } from "@/lib/server/http";
import { requireWorkspace } from "@/lib/server/session";

export const GET = (request: Request) =>
  handle(async () => {
    const workspace = await requireWorkspace();
    return ok(
      await discoverBuyers(
        workspace,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    );
  });

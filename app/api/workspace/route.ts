import { handle, ok } from "@/lib/server/http";
import { requireWorkspace } from "@/lib/server/session";
import { snapshot } from "@/lib/server/records";
export const GET = (r: Request) =>
  handle(async () => {
    const page = Math.min(
      10000,
      Math.max(
        1,
        Math.floor(Number(new URL(r.url).searchParams.get("page")) || 1),
      ),
    );
    return ok(await snapshot(await requireWorkspace(), page));
  });

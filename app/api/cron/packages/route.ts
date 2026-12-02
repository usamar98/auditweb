import { handle, machine, ok } from "@/lib/server/http";
import { runPitchPackages } from "@/lib/server/pitch-batches";
import { cleanPitchVideoFiles } from "@/lib/server/pitch-video-files";
export const maxDuration = 90;
export const GET = (request: Request) =>
  handle(async () => {
    machine(request, "CRON_SECRET");
    const [packages, videosRemoved] = await Promise.all([
      runPitchPackages(12),
      cleanPitchVideoFiles(),
    ]);
    return ok({ ...packages, videosRemoved });
  });

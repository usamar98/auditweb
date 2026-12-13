import { handle, machine, ok } from "@/lib/server/http";
import { finishWaitingPitches } from "@/lib/server/quick-pitches";
import { runPitchPackages } from "@/lib/server/pitch-batches";
import { cleanPitchVideoFiles } from "@/lib/server/pitch-video-files";
export const maxDuration = 90;
export const GET = (request: Request) =>
  handle(async () => {
    machine(request, "CRON_SECRET");
    const [packages, videosRemoved, quickPitches] = await Promise.all([
      runPitchPackages(12),
      cleanPitchVideoFiles(),
      finishWaitingPitches(),
    ]);
    return ok({ ...packages, videosRemoved, quickPitches });
  });

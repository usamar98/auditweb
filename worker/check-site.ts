import { analyze } from "./analyze";
const url = process.argv[2];
if (!url) throw new Error("Pass the public URL of the page to check.");
void analyze({
  id: "local-check",
  lease: "local",
  url,
  services: [],
  limited: true,
})
  .then(({ result }) => {
    console.log(
      JSON.stringify(
        {
          url: result.url,
          observedAt: result.observedAt,
          title: result.raw.title,
          findings: result.findings.length,
          score: result.score.total,
          limitations: result.limitations,
        },
        null,
        2,
      ),
    );
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : "Scan failed.");
    process.exitCode = 1;
  });

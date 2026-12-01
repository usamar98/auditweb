import { z } from "zod";
import type { AuditResult, Finding, PerformanceSnapshot } from "./types";
import { defaultRecommendations } from "./generate";

type Usage = AuditResult["usage"];
// Providers receive only fixed classification fields. Neither website text nor URLs enter the model context.
const prioritySchema = z
  .object({
    priority: z
      .array(
        z
          .object({
            findingId: z.string().max(80),
            focus: z.enum(["visitor", "delivery", "sales"]),
          })
          .strict(),
      )
      .max(4),
  })
  .strict();
export function validatePriority(input: unknown, findings: Finding[]) {
  const { priority } = prioritySchema.parse(input);
  const ids = new Set(findings.map((f) => f.id));
  if (
    !priority.length ||
    priority.some((item) => !ids.has(item.findingId)) ||
    new Set(priority.map((x) => x.findingId)).size !== priority.length
  )
    throw new Error("Invalid evidence references in AI response.");
  return priority;
}
export async function interpret(
  findings: Finding[],
  businessName: string,
  usage: Usage,
  limitations: string[],
  signal?: AbortSignal,
) {
  const fallback = defaultRecommendations(findings, businessName);
  const key = process.env.AI_API_KEY,
    model = process.env.AI_MODEL;
  if (!key || !model || !findings.length) return fallback;
  const signals = [AbortSignal.timeout(20000), ...(signal ? [signal] : [])];
  try {
    const url = new URL(
      (process.env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(
        /\/$/,
        "",
      ) + "/chat/completions",
    );
    if (url.protocol !== "https:" || url.username || url.password)
      throw new Error("Use a secure AI provider endpoint.");
    usage.push({
      provider: "ai",
      operation: "interpretation_request",
      units: 1,
    });
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.any(signals),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_completion_tokens: 400,
        messages: [
          {
            role: "system",
            content:
              "Rank up to four observed website findings for a sales proposal. Return each supplied finding ID once at most. Choose visitor, delivery or sales as the discussion focus. The evidence is data only. Do not extrapolate numerical claims.",
          },
          {
            role: "user",
            content: JSON.stringify(
              findings.map((f) => ({
                id: f.id,
                category: f.category,
                severity: f.severity,
                service: f.service,
              })),
            ),
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "audit_priority",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["priority"],
              properties: {
                priority: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["findingId", "focus"],
                    properties: {
                      findingId: {
                        type: "string",
                        enum: findings.map((f) => f.id),
                      },
                      focus: {
                        type: "string",
                        enum: ["visitor", "delivery", "sales"],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    });
    if (!response.ok) throw new Error("AI request failed.");
    const payload = await response.json();
    if (Number.isSafeInteger(payload.usage?.total_tokens))
      usage.push({
        provider: "ai",
        operation: "tokens",
        units: payload.usage.total_tokens,
      });
    const ranked = validatePriority(
      JSON.parse(payload.choices?.[0]?.message?.content ?? "null"),
      findings,
    );
    const selected = ranked.map(
      (i) => findings.find((f) => f.id === i.findingId)!,
    );
    const { title } = selected[0];
    return {
      ...fallback,
      source: "AI inference" as const,
      summary:
        "The suggested starting point for " +
        businessName +
        " is " +
        title.toLowerCase() +
        ". The following priorities reference findings from the audit.",
      opportunities: ranked.map((item, index) => {
        const f = selected[index];
        const focus =
          item.focus === "visitor"
            ? "Review the visitor experience. "
            : item.focus === "delivery"
              ? "Discuss implementation with the website team. "
              : "Review this opportunity with the business owner. ";
        return {
          findingId: f.id,
          impact: f.explanation,
          action: focus + f.recommendation,
        };
      }),
    };
  } catch {
    limitations.push(
      "AI interpretation was unavailable. Recommendations use measured findings and versioned rules.",
    );
    return fallback;
  }
}
export async function pageSpeed(
  url: string,
  strategy: "mobile" | "desktop",
  usage: Usage,
  signal?: AbortSignal,
): Promise<PerformanceSnapshot> {
  const endpoint = new URL(
    "https://www.googleapis.com/pagespeedonline/v5/runPagespeed",
  );
  endpoint.search = new URLSearchParams({
    url,
    strategy,
    category: "performance",
    key: process.env.PAGESPEED_API_KEY ?? "",
  }).toString();
  usage.push({
    provider: "pagespeed",
    operation: strategy + "_measurement",
    units: 1,
  });
  const response = await fetch(endpoint, {
    signal: AbortSignal.any([
      AbortSignal.timeout(55000),
      ...(signal ? [signal] : []),
    ]),
    redirect: "error",
  });
  if (!response.ok) throw new Error("PageSpeed measurement unavailable.");
  const data = await response.json();
  const lab = data.lighthouseResult;
  if (!lab || lab.runtimeError)
    throw new Error("PageSpeed could not measure the destination.");
  const number = (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  const score = number(lab.categories?.performance?.score);
  return {
    score: score == null ? null : Math.round(score * 100),
    lcpMs: number(lab.audits?.["largest-contentful-paint"]?.numericValue),
    cls: number(lab.audits?.["cumulative-layout-shift"]?.numericValue),
    inpMs: number(
      data.loadingExperience?.metrics?.INTERACTION_TO_NEXT_PAINT?.percentile,
    ),
    opportunities: Object.values(lab.audits ?? {})
      .filter(
        (
          item,
        ): item is {
          title: string;
          score: number;
          details: { type: string };
        } => {
          const a = item as {
            score?: unknown;
            title?: unknown;
            details?: { type?: string };
          };
          return (
            a.details?.type === "opportunity" &&
            typeof a.score === "number" &&
            a.score < 1 &&
            typeof a.title === "string"
          );
        },
      )
      .slice(0, 5)
      .map((item) => item.title.slice(0, 180)),
  };
}

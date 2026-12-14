import { z } from "zod";
import { day, detectService } from "./model";
import type { Normalized } from "./providers";
import { brazilMunicipality, marketData } from "../server/market-data";
import { resolveCity } from "../server/discovery-open-map";
import { businessWords } from "../server/discovery-website-match";

// The TED query accepts ISO 3166-1 alpha-3 codes. No user text is interpolated.
const eu: Record<string, string> = {
  AT: "AUT",
  BE: "BEL",
  BG: "BGR",
  HR: "HRV",
  CY: "CYP",
  CZ: "CZE",
  DK: "DNK",
  EE: "EST",
  FI: "FIN",
  FR: "FRA",
  DE: "DEU",
  GR: "GRC",
  HU: "HUN",
  IE: "IRL",
  IT: "ITA",
  LV: "LVA",
  LT: "LTU",
  LU: "LUX",
  MT: "MLT",
  NL: "NLD",
  PL: "POL",
  PT: "PRT",
  RO: "ROU",
  SK: "SVK",
  SI: "SVN",
  ES: "ESP",
  SE: "SWE",
};

export function buyerSource(country: string) {
  return country === "BR"
    ? "pncp"
    : Object.hasOwn(eu, country)
      ? "ted"
      : undefined;
}

function digitalService(text: string) {
  const words = businessWords(text);
  if (
    /\b(?:refonte|redesign|reformulacao|rediseno|relaunch|modernizacao)\b.{0,55}\b(?:website|web|site|portal|internet|webseite)\b/.test(
      words,
    )
  )
    return "Website redesign";
  if (
    /\b(?:manutencao|maintenance|wartung|mantenimiento|utrzymanie)\b.{0,65}\b(?:website|web|site|portal|internet|webseite)\b/.test(
      words,
    )
  )
    return "Website maintenance";
  if (
    /\b(?:desenvolvimento|criacao|confeccao|implementacao|desarrollo|diseno|creation|conception|entwicklung|erstellung|progettazione|realizzazione)\b.{0,65}\b(?:website|web|site|sites|portal|portais|webseite|internet|sito)\b/.test(
      words,
    )
  )
    return "Website design";
  if (/\bmarketing digital\b/.test(words)) return "Digital marketing";
  return detectService(text);
}

function notice(
  fields: Pick<
    Normalized,
    | "source"
    | "source_url"
    | "external_id"
    | "country"
    | "location"
    | "buyer"
    | "published_at"
  > & {
    text: string;
    deadline: string;
    checkedAt: string;
    webDesign?: boolean;
  },
): Normalized | null {
  const { text, checkedAt, webDesign, deadline, ...identity } = fields;
  const observed = Date.parse(checkedAt);
  const closes = Date.parse(deadline);
  if (
    !Number.isFinite(observed) ||
    !Number.isFinite(closes) ||
    closes <= observed ||
    !fields.published_at ||
    !Number.isFinite(Date.parse(fields.published_at)) ||
    Date.parse(fields.published_at) > observed
  )
    return null;
  const service = digitalService(text) ?? (webDesign ? "Website design" : null);
  if (!service || !text.trim()) return null;
  return {
    ...identity,
    workspace_id: null,
    title: text.slice(0, 400),
    summary: text.slice(0, 1600),
    evidence: text.slice(0, 650),
    website: null,
    service,
    industry: null,
    verified_at: checkedAt,
    updated_source_at: fields.published_at,
    deadline: new Date(closes).toISOString(),
    budget_min: null,
    budget_max: null,
    budget_estimate: null,
    budget_status: "unknown",
    currency: null,
    classification: "Public RFP or tender",
    status: "open",
    source_status: "available",
    business_contact: null,
  };
}

const translated = z.record(
  z.string(),
  z.union([z.string(), z.array(z.string())]),
);
const tender = z.object({
  "form-type": z.literal("competition"),
  "publication-number": z.string().regex(/^\d{1,9}-\d{4}$/),
  "publication-date": z.string(),
  "title-proc": translated,
  "buyer-name": translated,
  "buyer-city": translated,
  "buyer-country": z.array(z.string()).length(1),
  "main-classification-proc": z.array(z.string()).optional(),
  "deadline-receipt-tender-date-lot": z.array(z.string()).length(1),
  "deadline-receipt-tender-time-lot": z.array(z.string()).length(1),
});
function textValue(record: z.infer<typeof translated>) {
  const values = [record.mul, record.eng, ...Object.values(record)].find(
    Boolean,
  );
  return (
    Array.isArray(values)
      ? values.length === 1
        ? values[0]
        : ""
      : (values ?? "")
  ).trim();
}
const datePart = /^(\d{4}-\d{2}-\d{2})(Z|[+-]\d\d:\d\d)?$/;

export function tedNotice(raw: unknown, country: string, checkedAt: string) {
  const parsed = tender.safeParse(raw);
  if (!parsed.success) return null;
  const item = parsed.data;
  if (item["buyer-country"][0] !== eu[country]) return null;
  const published = datePart.exec(item["publication-date"]);
  const date = datePart.exec(item["deadline-receipt-tender-date-lot"][0]);
  const time = /^(\d\d:\d\d:\d\d)(Z|[+-]\d\d:\d\d)?$/.exec(
    item["deadline-receipt-tender-time-lot"][0],
  );
  // Reject ambiguous lot deadlines rather than pairing unrelated dates and times.
  if (
    !published ||
    !date ||
    !time ||
    !(time[2] || date[2]) ||
    (time[2] && date[2] && time[2] !== date[2])
  )
    return null;
  const city = textValue(item["buyer-city"]);
  const buyer = textValue(item["buyer-name"]);
  if (!city || !buyer) return null;
  const id = item["publication-number"];
  return notice({
    source: "ted",
    external_id: id,
    source_url: "https://ted.europa.eu/en/notice/-/detail/" + id,
    country,
    location: city.slice(0, 200),
    buyer: buyer.slice(0, 300),
    text: textValue(item["title-proc"]),
    published_at: published[1] + "T00:00:00" + (published[2] || "Z"),
    deadline: date[1] + "T" + time[1] + (time[2] || date[2]),
    webDesign: item["main-classification-proc"]?.includes("72413000"),
    checkedAt,
  });
}

const compra = z.object({
  situacaoCompraId: z.literal(1),
  objetoCompra: z.string().trim().min(5),
  orgaoEntidade: z.object({
    razaoSocial: z.string().trim().min(1),
    cnpj: z.string().regex(/^[A-Z0-9]{12}\d{2}$/),
  }),
  unidadeOrgao: z.object({
    municipioNome: z.string().trim().min(1),
    codigoIbge: z.coerce.string(),
    ufSigla: z.string(),
  }),
  anoCompra: z.number().int().min(2020).max(9999),
  sequencialCompra: z.number().int().positive(),
  dataPublicacaoPncp: z.string(),
  dataAberturaProposta: z.string(),
  dataEncerramentoProposta: z.string(),
});
function brasilia(raw: string) {
  const ms = Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(raw) ? raw : raw + "-03:00");
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
export function pncpNotice(
  raw: unknown,
  municipality: string,
  checkedAt: string,
) {
  const parsed = compra.safeParse(raw);
  if (!parsed.success) return null;
  const v = parsed.data;
  const opens = brasilia(v.dataAberturaProposta),
    closes = brasilia(v.dataEncerramentoProposta);
  if (
    v.unidadeOrgao.codigoIbge !== municipality ||
    !opens ||
    !closes ||
    Date.parse(opens) > Date.parse(checkedAt)
  )
    return null;
  const id = [v.orgaoEntidade.cnpj, v.anoCompra, v.sequencialCompra].join("/");
  return notice({
    source: "pncp",
    external_id: id,
    source_url: "https://pncp.gov.br/app/editais/" + id,
    country: "BR",
    location: v.unidadeOrgao.municipioNome.slice(0, 200),
    buyer: v.orgaoEntidade.razaoSocial.slice(0, 300),
    text: v.objetoCompra,
    published_at: brasilia(v.dataPublicacaoPncp),
    deadline: closes,
    checkedAt,
  });
}

// A bounded sample per public market, independent of the workspace's private
// search words. Exact city and niche matching happens in discoverBuyers.
export async function internationalRequests(
  country: string,
  city: string,
  checkedAt: string,
  request: typeof fetch = fetch,
) {
  const signal = AbortSignal.timeout(10000);
  if (buyerSource(country) === "ted") {
    const payload = {
      query:
        "form-type=competition AND buyer-country=" +
        eu[country] +
        " AND classification-cpv IN (72413000 72415000 72420000 72421000 72422000) AND deadline-receipt-tender-date-lot>=today() SORT BY publication-date DESC",
      fields: Object.keys(tender.shape),
      limit: 100,
      page: 1,
      scope: "ACTIVE",
      onlyLatestVersions: true,
    };
    const data = await marketData(
      "https://api.ted.europa.eu/v3/notices/search",
      signal,
      request,
      payload,
    );
    const result = z.object({ notices: z.array(z.unknown()) }).parse(data);
    return result.notices
      .map((row) => tedNotice(row, country, checkedAt))
      .filter((r): r is Normalized => !!r);
  }
  if (country !== "BR") return [];
  const center = await resolveCity({ city, country }, { requireUnique: true });
  const place = await brazilMunicipality(center, signal, request);
  if (!place) throw new Error("Municipality not available.");
  const params = new URLSearchParams({
    codigoMunicipioIbge: place.id,
    pagina: "1",
    tamanhoPagina: "50",
    dataFinal: new Date(Date.parse(checkedAt) + 90 * day)
      .toISOString()
      .slice(0, 10)
      .replaceAll("-", ""),
  });
  const data = await marketData(
    "https://pncp.gov.br/api/consulta/v1/contratacoes/proposta?" + params,
    signal,
    request,
  );
  if (data === null) return [];
  return z
    .object({ data: z.array(z.unknown()) })
    .parse(data)
    .data.map((row) => pncpNotice(row, place.id, checkedAt))
    .filter((r): r is Normalized => !!r);
}

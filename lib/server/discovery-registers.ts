import { z } from "zod";
import { nicheKey, type NicheKey } from "../discovery/language";
import { DISCOVERY_RESULT_LIMIT } from "../discovery/limits";
import type { DiscoveryQuery, Opportunity } from "../discovery/types";
import { listingOpportunity } from "./discovery-evidence";
import {
  collectBusinesses,
  distanceKm,
  matchesCity,
  type CityCenter,
} from "./discovery-geo";
import { businessWords } from "./discovery-website-match";
import { brazilMunicipality, marketData } from "./market-data";

// Use exact activity classifications for Brazil and France. Skip broad codes
// (e.g. general construction work for roofers) that would misclassify leads.
const activities: Record<NicheKey, { br?: string; fr?: string; mx: string }> = {
  dentist: { br: "8630504", fr: "86.23Z", mx: "dentales" },
  restaurant: { br: "5611201", fr: "56.10A", mx: "restaurantes" },
  cafe: { mx: "cafeterías" },
  bakery: { br: "1091102", fr: "10.71C", mx: "panificación" },
  hair_salon: { br: "9602501", fr: "96.02A", mx: "salones,de,belleza" },
  clothing_store: { br: "4781400", fr: "47.71Z", mx: "ropa" },
  gym: { br: "9313100", fr: "93.13Z", mx: "acondicionamiento,físico" },
  lawyer: { br: "6911701", fr: "69.10Z", mx: "abogados" },
  auto_repair_shop: { br: "4520001", fr: "45.20A", mx: "reparación,mecánica" },
  plumber: { br: "4322301", fr: "43.22A", mx: "plomería" },
  hvac_contractor: { br: "4322302", fr: "43.22B", mx: "aire,acondicionado" },
  electrician: { br: "4321500", fr: "43.21A", mx: "instalaciones,eléctricas" },
  landscaper: { br: "8130300", fr: "81.30Z", mx: "jardinería" },
  house_cleaning_service: { br: "8121400", fr: "81.21Z", mx: "limpieza" },
  construction_company: { br: "4120400", fr: "41.20B", mx: "edificación" },
  roofing_contractor: { fr: "43.91B", mx: "techos" },
};

type Context = {
  query: DiscoveryQuery;
  center: CityCenter;
  checkedAt: string;
  signal: AbortSignal;
  request: typeof fetch;
};
const rows = z.array(z.unknown());
const field = z.string().nullish();
function join(...parts: (string | null | undefined)[]) {
  return parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(", ")
    .slice(0, 600);
}
function pin(latitude: unknown, longitude: unknown) {
  if (!String(latitude ?? "").trim() || !String(longitude ?? "").trim()) return;
  const lat = Number(latitude),
    lon = Number(longitude);
  if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
    return { latitude: lat, longitude: lon };
}
function addListing(
  ctx: Context,
  output: Opportunity[],
  locality: string,
  details: Omit<
    Parameters<typeof listingOpportunity>[0],
    "industry" | "checkedAt"
  >,
  activity: string,
) {
  const { center, query, checkedAt } = ctx;
  const distance =
    details.coordinates && distanceKm(center, details.coordinates);
  if (query.radiusKm === null) {
    if (
      details.source !== "cnpj" &&
      !matchesCity(query, center, locality, details.coordinates)
    )
      return;
  } else if (distance === undefined || distance > query.radiusKm) return;
  const name = details.name.trim().slice(0, 300);
  if (!name || !details.location) return;
  const lead = listingOpportunity({
    ...details,
    name,
    industry: query.industry,
    checkedAt,
  });
  if (!lead) return;
  if (distance !== undefined) lead.distanceKm = distance;
  lead.evidence.push({
    label: "Business register",
    detail: activity.slice(0, 800),
    url: lead.sourceUrl,
    checkedAt,
  });
  output.push(lead);
}

const mexican = z.object({
  Id: z.string().regex(/^\d{1,16}$/),
  Nombre: z.string(),
  Clase_actividad: z.string(),
  Ubicacion: z.string(),
  Calle: field,
  Num_Exterior: field,
  Colonia: field,
  CP: field,
  Longitud: z.union([z.string(), z.number()]),
  Latitud: z.union([z.string(), z.number()]),
  Telefono: field,
  Correo_e: field,
  Sitio_internet: field,
});
async function denue(ctx: Context, phrase: string, token: string) {
  const { query, center, signal, request } = ctx;
  const city = center.cityName;
  if (!city) return [];
  const condition = phrase.split(",").map(encodeURIComponent).join(",");
  // DENUE caps the proximity endpoint at 5 km. The city query has no radius.
  const method =
    query.radiusKm === null
      ? "BuscarEntidad/" +
        condition +
        "," +
        encodeURIComponent(city) +
        "/00/1/60"
      : "Buscar/" +
        condition +
        "/" +
        center.latitude +
        "," +
        center.longitude +
        "/5000";
  const data = await marketData(
    "https://www.inegi.org.mx/app/api/denue/v1/consulta/" +
      method +
      "/" +
      encodeURIComponent(token),
    signal,
    request,
  );
  const output: Opportunity[] = [];
  for (const raw of rows.parse(data ?? []).slice(0, 200)) {
    const item = mexican.safeParse(raw);
    if (!item.success) continue;
    const v = item.data,
      coordinates = pin(v.Latitud, v.Longitud);
    if (
      !coordinates ||
      !(" " + businessWords(v.Clase_actividad + " " + v.Nombre) + " ").includes(
        " " + businessWords(phrase) + " ",
      )
    )
      continue;
    const place = v.Ubicacion.split(",").map((s) => s.trim());
    const locality =
      city === "Ciudad de México" &&
      businessWords(place.at(-1) ?? "") === "ciudad de mexico"
        ? city
        : place[0];
    addListing(
      ctx,
      output,
      locality,
      {
        id: "denue:" + v.Id,
        source: "denue",
        sourceUrl: "https://www.inegi.org.mx/app/mapa/denue/",
        name: v.Nombre,
        location: join(
          [v.Calle, v.Num_Exterior].filter(Boolean).join(" "),
          v.Colonia,
          v.Ubicacion,
          v.CP,
        ),
        coordinates,
        links: [v.Sitio_internet],
        emails: [v.Correo_e],
        phones: [v.Telefono],
      },
      "Fuente: INEGI, DENUE · " + v.Id + " · " + v.Clase_actividad,
    );
  }
  return output;
}

const brazilian = z.object({
  cnpj: z.string().regex(/^[A-Z0-9]{12}\d{2}$/),
  nome_fantasia: field,
  razao_social: field,
  situacao_cadastral: z.literal(2),
  codigo_municipio_ibge: z.coerce.string(),
  uf: z.string(),
  municipio: z.string(),
  cnae_fiscal: z.coerce.string(),
  cnae_fiscal_descricao: field,
  logradouro: field,
  numero: field,
  bairro: field,
  opcao_pelo_mei: z.boolean().nullish(),
  codigo_natureza_juridica: z.coerce.string(),
});
async function cnpj(ctx: Context, code: string) {
  const place = await brazilMunicipality(ctx.center, ctx.signal, ctx.request);
  if (!place) return [];
  const params = new URLSearchParams({
    municipio: place.id,
    cnae_fiscal: code,
    limit: "60",
  });
  const data = await marketData(
    "https://minhareceita.org/?" + params,
    ctx.signal,
    ctx.request,
  );
  const output: Opportunity[] = [];
  for (const raw of z.object({ data: rows }).parse(data).data) {
    const item = brazilian.safeParse(raw);
    if (!item.success) continue;
    const v = item.data;
    if (
      v.cnae_fiscal !== code ||
      v.codigo_municipio_ibge !== place.id ||
      v.uf !== place.uf ||
      v.opcao_pelo_mei ||
      v.codigo_natureza_juridica === "2135"
    )
      continue;
    // Registry telephone numbers and personal/ownership details aren't verified
    // storefront contacts. Only keep the public business identity and address.
    addListing(
      ctx,
      output,
      v.municipio,
      {
        id: "cnpj:" + v.cnpj,
        source: "cnpj",
        sourceUrl: "https://minhareceita.org/" + v.cnpj,
        name: v.nome_fantasia || v.razao_social || "",
        links: [],
        location: join(
          [v.logradouro, v.numero].filter(Boolean).join(" "),
          v.bairro,
          v.municipio,
          v.uf,
        ),
      },
      "Receita Federal · CNPJ " +
        v.cnpj +
        " · " +
        (v.cnae_fiscal_descricao || "CNAE " + code),
    );
  }
  return output;
}

const company = z.object({
  nom_raison_sociale: field,
  statut_diffusion: z.literal("O"),
  nature_juridique: z.string(),
  etat_administratif: z.literal("A"),
  matching_etablissements: rows,
});
const branch = z.object({
  siret: z.string().regex(/^\d{14}$/),
  activite_principale: z.string(),
  etat_administratif: z.literal("A"),
  statut_diffusion_etablissement: z.literal("O"),
  libelle_commune: z.string(),
  commune: z.string(),
  adresse: z.string(),
  nom_commercial: field,
  liste_enseignes: z.array(z.string()).nullish(),
  latitude: z.unknown(),
  longitude: z.unknown(),
});
async function communes(ctx: Context) {
  const { latitude, longitude } = ctx.center;
  const data = await marketData(
    "https://geo.api.gouv.fr/communes?lat=" +
      latitude +
      "&lon=" +
      longitude +
      "&fields=nom,code",
    ctx.signal,
    ctx.request,
  );
  const place = z
    .array(
      z.object({ nom: z.string(), code: z.string().regex(/^[0-9A-Z]{5}$/) }),
    )
    .parse(data)
    .find(
      (entry) =>
        businessWords(entry.nom) === businessWords(ctx.center.cityName ?? ""),
    );
  if (!place) return [];
  // INSEE assigns establishment codes to individual municipal arrondissements.
  const districts: Record<string, [number, number]> = {
    "75056": [75101, 20],
    "69123": [69381, 9],
    "13055": [13201, 16],
  };
  const district = districts[place.code];
  return district
    ? Array.from({ length: district[1] }, (_, i) => String(district[0] + i))
    : [place.code];
}
async function sirene(ctx: Context, code: string) {
  const { center, query, signal, request } = ctx;
  const params = new URLSearchParams({
    activite_principale: code,
    per_page: "25",
  });
  const cities = query.radiusKm === null ? await communes(ctx) : null;
  if (cities) {
    if (!cities.length) return [];
    params.set("code_commune", cities.join(","));
    params.set("etat_administratif", "A");
  } else {
    params.set("lat", String(center.latitude));
    params.set("long", String(center.longitude));
    params.set("radius", String(query.radiusKm));
  }
  const data = await marketData(
    "https://recherche-entreprises.api.gouv.fr/" +
      (cities ? "search" : "near_point") +
      "?" +
      params,
    signal,
    request,
  );
  const output: Opportunity[] = [];
  for (const raw of z.object({ results: rows }).parse(data).results) {
    const org = company.safeParse(raw);
    if (!org.success || org.data.nature_juridique === "1000") continue;
    for (const record of org.data.matching_etablissements) {
      const entry = branch.safeParse(record);
      if (!entry.success) continue;
      const v = entry.data;
      if (
        v.activite_principale !== code ||
        (cities && !cities.includes(v.commune))
      )
        continue;
      addListing(
        ctx,
        output,
        v.libelle_commune,
        {
          id: "sirene:" + v.siret,
          source: "sirene",
          sourceUrl:
            "https://annuaire-entreprises.data.gouv.fr/etablissement/" +
            v.siret,
          name:
            v.nom_commercial ||
            v.liste_enseignes?.[0] ||
            org.data.nom_raison_sociale ||
            "",
          location: v.adresse.slice(0, 600),
          coordinates: pin(v.latitude, v.longitude),
          links: [],
        },
        "INSEE · SIRET " + v.siret + " · NAF " + code,
      );
    }
  }
  return output;
}

export type RegisterSearch = { rows: Opportunity[]; coverage: string };
export async function searchRegister(
  query: DiscoveryQuery,
  center: CityCenter,
  checkedAt: string,
  request: typeof fetch = fetch,
): Promise<RegisterSearch | undefined> {
  const key = nicheKey(query.industry);
  if (!key || query.minRating) return;
  const { mx, fr, br } = activities[key];
  const ctx = {
    query,
    center,
    checkedAt,
    request,
    signal: AbortSignal.timeout(8500),
  };
  const token = process.env.INEGI_DENUE_TOKEN?.trim();
  const source =
    query.country === "MX" && token
      ? { label: "INEGI DENUE", run: () => denue(ctx, mx, token) }
      : query.country === "FR" && fr
        ? { label: "INSEE Sirene", run: () => sirene(ctx, fr) }
        : query.country === "BR" && query.radiusKm === null && br
          ? { label: "CNPJ", run: () => cnpj(ctx, br) }
          : null;
  if (!source) return;
  try {
    const results = collectBusinesses(
      await source.run(),
      DISCOVERY_RESULT_LIMIT,
    );
    const scope =
      query.country === "MX" && query.radiusKm !== null
        ? " within the central 5 km"
        : "";
    return { rows: results, coverage: source.label + " checked" + scope + "." };
  } catch {
    return { rows: [], coverage: source.label + " was unavailable." };
  }
}

// Reserve one slot in four for additional register matches when both sources
// fill a page. A sparse source never leaves an otherwise usable slot empty.
export function combineRegister(primary: Opportunity[], extra: Opportunity[]) {
  if (!extra.length) return collectBusinesses(primary, DISCOVERY_RESULT_LIMIT);
  const pool: Opportunity[] = [];
  for (
    let i = 0;
    i < Math.max(extra.length, Math.ceil(primary.length / 3));
    i++
  ) {
    pool.push(...primary.slice(i * 3, i * 3 + 3));
    if (extra[i]) pool.push(extra[i]);
  }
  return collectBusinesses(pool, DISCOVERY_RESULT_LIMIT);
}

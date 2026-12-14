import { z } from "zod";
import { readText } from "./http";
import type { CityCenter } from "./discovery-geo";
import { businessWords } from "./discovery-website-match";

// Only called with fixed, server-owned public endpoints. Never propagate provider
// errors (in particular, the DENUE request path contains a credential).
export async function marketData(
  url: string,
  signal: AbortSignal,
  request: typeof fetch,
  payload?: object,
): Promise<unknown> {
  const res = await request(url, {
    ...(payload && { method: "POST", body: JSON.stringify(payload) }),
    headers: {
      Accept: "application/json",
      ...(payload && { "Content-Type": "application/json" }),
    },
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error("Public source unavailable.");
  return JSON.parse(await readText(res, 4_000_000));
}

// GeoNames BR admin codes are not the IBGE numeric state identifiers.
const brazilStates: Record<string, string> = {
  "01": "AC",
  "02": "AL",
  "03": "AP",
  "04": "AM",
  "05": "BA",
  "06": "CE",
  "07": "DF",
  "08": "ES",
  "11": "MS",
  "13": "MA",
  "14": "MT",
  "15": "MG",
  "16": "PA",
  "17": "PB",
  "18": "PR",
  "20": "PI",
  "21": "RJ",
  "22": "RN",
  "23": "RS",
  "24": "RO",
  "25": "RR",
  "26": "SC",
  "27": "SP",
  "28": "SE",
  "29": "GO",
  "30": "PE",
  "31": "TO",
};
const stateCities = new Map<
  string,
  { expires: number; entries: Map<string, string> }
>();
export async function brazilMunicipality(
  center: CityCenter,
  signal: AbortSignal,
  request: typeof fetch,
) {
  const uf = brazilStates[center.adminCode ?? ""];
  if (!uf || !center.cityName) return;
  let state = stateCities.get(uf);
  if (!state || state.expires < Date.now()) {
    const data = await marketData(
      "https://servicodados.ibge.gov.br/api/v1/localidades/estados/" +
        uf +
        "/municipios",
      signal,
      request,
    );
    const cities = z
      .array(
        z.object({
          id: z.number().int().min(1000000).max(9999999),
          nome: z.string(),
        }),
      )
      .parse(data);
    state = {
      expires: Date.now() + 86400_000,
      entries: new Map(
        cities.map((c) => [businessWords(c.nome), String(c.id)]),
      ),
    };
    stateCities.set(uf, state);
  }
  const id = state.entries.get(businessWords(center.cityName));
  return id ? { id, uf } : undefined;
}

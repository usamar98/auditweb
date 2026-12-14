import assert from "node:assert/strict";
import test from "node:test";
import {
  discoveryQuerySchema,
  opportunitySchema,
} from "../lib/discovery/types";
import {
  combineRegister,
  searchRegister,
} from "../lib/server/discovery-registers";
import { resolveCity } from "../lib/server/discovery-open-map";
import { discoveryCityOptions } from "../lib/server/discovery-city-options";
import {
  internationalRequests,
  pncpNotice,
  tedNotice,
} from "../lib/radar/international";
import { activeRequest } from "../lib/radar/model";
import { buyerMatches, discoverBuyers } from "../lib/server/discovery-buyers";
import { issueOpportunity } from "../lib/server/discovery-market-proof";
import { listingOpportunity } from "../lib/server/discovery-evidence";
import { watchMarket } from "../lib/server/discovery-markets";
import { randomUUID } from "node:crypto";

const checkedAt = "2026-12-14T10:00:00.000Z";

test("local and English city names resolve to the same place", async () => {
  for (const [country, oldName, local] of [
    ["DE", "Munich", "München"],
    ["MX", "Mexico City", "Ciudad de México"],
    ["PT", "Lisbon", "Lisboa"],
    ["PL", "Warsaw", "Warszawa"],
  ]) {
    const [first, second] = await Promise.all(
      [oldName, local].map((city) => resolveCity({ city, country })),
    );
    assert.deepEqual(first, second);
    assert.equal(first.cityName, local);
    assert.ok(
      (await discoveryCityOptions(oldName, country, true)).some((city) =>
        city.startsWith(local),
      ),
    );
  }
});

test("DENUE confines the token to the provider and checks city, radius and role contacts", async (t) => {
  const prev = process.env.INEGI_DENUE_TOKEN;
  t.after(() => {
    if (prev === undefined) delete process.env.INEGI_DENUE_TOKEN;
    else process.env.INEGI_DENUE_TOKEN = prev;
  });
  const input = discoveryQuerySchema.parse({
    country: "MX",
    city: "Guadalajara",
    industry: "dentists",
    radiusKm: null,
  });
  const center = {
    cityName: "Guadalajara",
    latitude: 20.67,
    longitude: -103.34,
  };
  const record = {
    Id: "913",
    Nombre: "Clínica Centro",
    Clase_actividad: "Consultorios dentales del sector privado",
    Ubicacion: "GUADALAJARA, Guadalajara, JALISCO",
    Calle: "Av Central",
    Num_Exterior: "17",
    Latitud: "20.671",
    Longitud: "-103.341",
    Telefono: "3333333333",
    Correo_e: "contacto@clinica.com",
    Sitio_internet: "www.clinica.com",
  };
  const calls: string[] = [];
  const fake: typeof fetch = async (url, init) => {
    assert.equal(init?.redirect, "error");
    calls.push(String(url));
    return Response.json([
      record,
      {
        ...record,
        Id: "914",
        Nombre: "Otra",
        Ubicacion: "Zapopan, Zapopan, Jalisco",
        Latitud: "19.6",
      },
      { ...record, Id: "915", Clase_actividad: "Restaurantes" },
      record,
    ]);
  };
  delete process.env.INEGI_DENUE_TOKEN;
  assert.equal(await searchRegister(input, center, checkedAt, fake), undefined);
  assert.equal(calls.length, 0);
  process.env.INEGI_DENUE_TOKEN = "test/token";
  const result = await searchRegister(input, center, checkedAt, fake);
  assert.match(
    calls[0],
    /BuscarEntidad\/dentales,Guadalajara\/00\/1\/60\/test%2Ftoken$/,
  );
  assert.equal(result?.rows.length, 1);
  const row = opportunitySchema.parse(result!.rows[0]);
  assert.equal(row.url, "https://www.clinica.com/");
  assert.ok(row.contacts?.some((c) => c.value === "contacto@clinica.com"));
  assert.doesNotMatch(JSON.stringify(result), /test(%2F|\/)token/);
  const radius = await searchRegister(
    { ...input, radiusKm: 15 },
    center,
    checkedAt,
    fake,
  );
  assert.match(calls[1], /\/5000\//);
  assert.match(radius!.coverage, /5 km/);
  assert.equal(radius?.rows.length, 1);
  assert.deepEqual(combineRegister([row], radius!.rows), [row]);
  const outage = await searchRegister(input, center, checkedAt, async () => {
    throw Error(calls[0]);
  });
  assert.deepEqual(outage, {
    rows: [],
    coverage: "INEGI DENUE was unavailable.",
  });
});

test("CNPJ only includes active companies with an exact city and code, never personal data or guessed points", async () => {
  const input = discoveryQuerySchema.parse({
    country: "BR",
    city: "São Paulo",
    industry: "Dentistas",
    radiusKm: null,
  });
  const center = await resolveCity(input);
  const company = {
    municipio: "SAO PAULO",
    uf: "SP",
    codigo_municipio_ibge: 3550308,
    cnae_fiscal: 8630504,
    situacao_cadastral: 2,
    cnpj: "00112233000144",
    nome_fantasia: "Clínica Paulista",
    codigo_natureza_juridica: 2062,
    email: "marcela@example.org",
    qsa: [{ nome_socio: "Private Name" }],
    ddd_telefone_1: "11987654321",
  };
  let calls = 0;
  const fake: typeof fetch = async (url) => {
    calls++;
    if (String(url).includes("ibge.gov.br"))
      return Response.json([{ id: 3550308, nome: "São Paulo" }]);
    assert.match(String(url), /municipio=3550308&cnae_fiscal=8630504/);
    return Response.json({
      data: [
        company,
        { ...company, cnpj: "00112233000145", situacao_cadastral: 8 },
        { ...company, cnpj: "00112233000146", codigo_municipio_ibge: 9999999 },
        { ...company, cnpj: "00112233000147", opcao_pelo_mei: true },
      ],
    });
  };
  assert.equal(
    await searchRegister({ ...input, radiusKm: 15 }, center, checkedAt, fake),
    undefined,
  );
  assert.equal(calls, 0);
  const result = await searchRegister(input, center, checkedAt, fake);
  assert.equal(result?.rows.length, 1);
  const row = opportunitySchema.parse(result!.rows[0]);
  assert.equal(row.distanceKm, undefined);
  assert.equal(row.websiteStatus, "not_listed");
  assert.doesNotMatch(JSON.stringify(row), /marcela|Private Name|11987654321/);
  assert.match(row.evidence[0].detail, /does not report website ownership/);
});

test("Sirene validates each branch status, diffusion, activity, arrondissement and distance", async () => {
  const input = discoveryQuerySchema.parse({
    country: "FR",
    city: "Paris",
    industry: "dentiste",
    radiusKm: 5,
  });
  const center = await resolveCity(input);
  const branch = {
    siret: "01234567890123",
    commune: "75101",
    libelle_commune: "PARIS",
    adresse: "45 rue de Paris",
    statut_diffusion_etablissement: "O",
    etat_administratif: "A",
    activite_principale: "86.23Z",
    latitude: 48.856,
    longitude: 2.352,
  };
  const company = {
    statut_diffusion: "O",
    nature_juridique: "5710",
    nom_raison_sociale: "Centre Dentaire",
    etat_administratif: "A",
    matching_etablissements: [
      branch,
      {
        ...branch,
        siret: "11111111111111",
        statut_diffusion_etablissement: "P",
      },
      { ...branch, siret: "22222222222222", etat_administratif: "F" },
      { ...branch, siret: "33333333333333", activite_principale: "43.22A" },
      { ...branch, siret: "44444444444444", commune: "69001", latitude: 45 },
    ],
  };
  const urls: URL[] = [];
  const fake: typeof fetch = async (input) => {
    const url = new URL(String(input));
    urls.push(url);
    if (url.hostname === "geo.api.gouv.fr")
      return Response.json([{ nom: "Paris", code: "75056" }]);
    return Response.json({ results: [company] });
  };
  for (const radiusKm of [5, null] as const) {
    const result = await searchRegister(
      { ...input, radiusKm },
      center,
      checkedAt,
      fake,
    );
    assert.equal(result?.rows.length, 1);
    assert.equal(
      opportunitySchema.parse(result?.rows[0]).id,
      "sirene:01234567890123",
    );
  }
  assert.equal(urls[0].searchParams.get("radius"), "5");
  assert.equal(urls[2].searchParams.get("code_commune")?.split(",").length, 20);
  assert.equal(urls[2].searchParams.has("radius"), false);
  assert.equal(
    await searchRegister({ ...input, minRating: 4 }, center, checkedAt, fake),
    undefined,
  );
});

const ted = {
  "form-type": "competition",
  "buyer-country": ["DEU"],
  "title-proc": { deu: "Neue Website für Zahnärzte" },
  "publication-number": "812345-2026",
  "publication-date": "2026-12-11+01:00",
  "buyer-city": { mul: ["München"] },
  "buyer-name": { deu: ["Verband der Zahnärzte"] },
  "main-classification-proc": ["72413000"],
  "deadline-receipt-tender-date-lot": ["2027-01-04+01:00"],
  "deadline-receipt-tender-time-lot": ["11:15:00+01:00"],
};
const pncp = {
  situacaoCompraId: 1,
  objetoCompra:
    "Contratação para criação de site para uma clínica odontológica.",
  orgaoEntidade: { razaoSocial: "Hospital Central", cnpj: "11223344556677" },
  unidadeOrgao: {
    municipioNome: "São Paulo",
    ufSigla: "SP",
    codigoIbge: "3550308",
  },
  anoCompra: 2026,
  sequencialCompra: 379,
  dataPublicacaoPncp: "2026-12-01T10:00:00",
  dataAberturaProposta: "2026-12-01T11:00:00",
  dataEncerramentoProposta: "2026-12-29T11:00:00",
};
test("TED and PNCP public calls use bounded market queries, verified deadlines and published buyer cities", async () => {
  const [german] = await internationalRequests(
    "DE",
    "Munich",
    checkedAt,
    async (url, init) => {
      assert.equal(String(url), "https://api.ted.europa.eu/v3/notices/search");
      const query = JSON.parse(String(init?.body));
      assert.match(query.query, /buyer-country=DEU/);
      assert.equal(query.onlyLatestVersions, true);
      return Response.json({ notices: [ted] });
    },
  );
  assert.equal(german.deadline, "2027-01-04T10:15:00.000Z");
  const [brazil] = await internationalRequests(
    "BR",
    "São Paulo",
    checkedAt,
    async (url) => {
      if (String(url).includes("ibge.gov.br"))
        return Response.json([{ id: 3550308, nome: "São Paulo" }]);
      assert.match(
        String(url),
        /codigoMunicipioIbge=3550308&pagina=1&tamanhoPagina=50&/,
      );
      return Response.json({ data: [pncp] });
    },
  );
  assert.equal(brazil.deadline, "2026-12-29T14:00:00.000Z");
  for (const record of [german, brazil]) {
    const row = { ...record, id: "record", created_at: checkedAt };
    assert.ok(activeRequest(row, Date.parse(checkedAt)));
    assert.equal(row.website, null);
    assert.equal(row.workspace_id, null);
    assert.ok(
      buyerMatches({
        industry: "Dentists",
        country: row.country!,
        city: row.country === "DE" ? "Munich" : "Sao Paulo",
      })(row),
    );
    assert.ok(
      !buyerMatches({
        industry: "law firms",
        country: row.country!,
        city: row.location!,
      })(row),
    );
  }
  assert.equal(
    tedNotice({ ...ted, "form-type": "result" }, "DE", checkedAt),
    null,
  );
  assert.equal(
    tedNotice(
      {
        ...ted,
        "deadline-receipt-tender-date-lot": ["2026-12-04", "2027-01-04"],
      },
      "DE",
      checkedAt,
    ),
    null,
  );
  assert.equal(tedNotice(ted, "FR", checkedAt), null);
  assert.equal(tedNotice(ted, "DE", "2027-01-05T00:00:00Z"), null);
  assert.equal(
    pncpNotice({ ...pncp, situacaoCompraId: 2 }, "3550308", checkedAt),
    null,
  );
  assert.equal(
    pncpNotice(
      { ...pncp, objetoCompra: "Aquisição de móveis hospitalares" },
      "3550308",
      checkedAt,
    ),
    null,
  );
  assert.equal(pncpNotice(pncp, "2222222", checkedAt), null);
  assert.equal(pncpNotice(pncp, "3550308", "2026-12-31T00:00:00Z"), null);
});

test("public feed refresh is paid, deduplicated and independent of workspace and watch content", async (t) => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://database.example.org",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-secret",
  };
  const previous = Object.keys(env).map((k) => [k, process.env[k]] as const);
  t.after(() => {
    for (const [k, v] of previous)
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  });
  Object.assign(process.env, env);
  const w = {
    id: randomUUID(),
    userId: randomUUID(),
    name: "Agency",
    email: "test@example.org",
    plan: "agency",
    onboarded: true,
    preferences: { services: ["Website design"] },
  };
  const input = {
    country: "DE",
    city: "Munich",
    industry: "Dentists",
    radiusKm: 15 as const,
  };
  const current = new Date().toISOString();
  const entry = {
    ...ted,
    "publication-date": "2023-01-01Z",
    "deadline-receipt-tender-date-lot": ["2098-01-01+01:00"],
  };
  let checks = 0;
  const saved: Record<string, unknown>[] = [];
  const baselines: unknown[][] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (raw: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(raw instanceof Request ? raw.url : String(raw));
      if (url.hostname === "api.ted.europa.eu") {
        checks++;
        assert.doesNotMatch(String(init?.body), /Munich|Dentists|example.org/);
        return Response.json({ notices: [entry, entry] });
      }
      assert.equal(url.hostname, "database.example.org");
      if (url.pathname.endsWith("/limit_request")) return Response.json(true);
      if (url.pathname.endsWith("/watch_discovery_market")) {
        baselines.push(JSON.parse(String(init?.body)).baseline);
        return Response.json(randomUUID());
      }
      if (url.pathname.endsWith("/radar_workspace_items"))
        return Response.json([]);
      if (init?.method === "POST") {
        assert.equal(
          url.searchParams.get("on_conflict"),
          "workspace_id,source,external_id",
        );
        saved.push(...JSON.parse(String(init?.body)));
        return new Response(null, { status: 201 });
      }
      return Response.json(
        url.searchParams.get("workspace_id") === "is.null"
          ? saved.map((r) => ({ ...r, id: randomUUID(), created_at: current }))
          : [],
      );
    },
  );
  await assert.rejects(discoverBuyers({ ...w, plan: "free" }, input));
  assert.equal(checks, 0);
  assert.equal((await discoverBuyers(w, input)).results[0]?.source, "ted");
  assert.equal(
    (
      await discoverBuyers(
        { ...w, id: randomUUID() },
        { ...input, industry: "Gyms" },
      )
    ).total,
    0,
  );
  assert.equal(checks, 1);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].workspace_id, null);
  assert.equal(saved[0].industry, null);

  const makeItem = (source: "overture" | "sirene") =>
    issueOpportunity(w.id, {
      ...listingOpportunity({
        id: source + ":123",
        name: "A clinic",
        location: "Paris",
        checkedAt: current,
        source,
        industry: "Dentists",
        sourceUrl: "https://example.org/clinic",
        links: [],
      })!,
      market: { ...input, country: "FR", city: "Paris" },
    });
  const map = makeItem("overture");
  await watchMarket(w, { ...map.market, baseline: [map, makeItem("sirene")] });
  await watchMarket(w, { ...map.market, baseline: [map] });
  assert.deepEqual(
    baselines.map((b) => b.length),
    [0, 1],
  );
});

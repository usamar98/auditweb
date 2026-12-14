import { cityAlternatives, localCity } from "../discovery/city-names";

type City = (typeof import("all-the-cities"))["default"][number];
type CityOption = {
  name: string;
  alternatives: string[];
  region: string;
  label: string;
  qualifiedLabel: string | null;
  population: number;
};

const fold = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const maxSuggestions = 8;
const countryIndexes = new Map<string, CityOption[]>();
let grouped: Promise<Map<string, City[]>> | undefined;

// Some GeoNames records already include the US state code, e.g. "Washington, D.C.".
export function cityLocalName(
  city: Pick<City, "name" | "country" | "adminCode">,
) {
  const comma = city.name.lastIndexOf(",");
  if (
    city.country === "US" &&
    comma >= 0 &&
    city.name
      .slice(comma + 1)
      .trim()
      .replaceAll(".", "") === city.adminCode
  )
    return city.name.slice(0, comma).trim();
  return localCity(city.country, city.name);
}

function citiesByCountry() {
  return (grouped ??= import("all-the-cities")
    .then(({ default: cities }) => {
      const countries = new Map<string, City[]>();
      for (const city of cities) {
        let group = countries.get(city.country);
        if (!group) {
          group = [];
          countries.set(city.country, group);
        }
        group.push(city);
      }
      return countries;
    })
    .catch((error) => {
      grouped = undefined;
      throw error;
    }));
}

async function sortedCities(country: string) {
  const groups = await citiesByCountry();
  const cached = countryIndexes.get(country);
  if (cached) return cached;
  const records = groups.get(country);
  if (!records) return [];
  const names = new Map<string, number>();
  const qualifiedNames = new Map<string, number>();
  for (const city of records) {
    const name = fold(cityLocalName(city));
    const key = `${name},${city.adminCode}`;
    names.set(name, (names.get(name) ?? 0) + 1);
    qualifiedNames.set(key, (qualifiedNames.get(key) ?? 0) + 1);
  }
  const index = records
    .map((city) => {
      const localName = cityLocalName(city);
      const name = fold(localName);
      const region =
        country === "US" && /^[A-Z]{2}$/.test(city.adminCode)
          ? city.adminCode
          : "";
      const needsRegion = !!region || (names.get(name) ?? 0) > 1;
      const qualifiedLabel = needsRegion
        ? `${localName}, ${city.adminCode}`
        : localName;
      const selectable =
        qualifiedNames.get(`${name},${city.adminCode}`) === 1 &&
        (!needsRegion || !!city.adminCode);
      return {
        name,
        alternatives: cityAlternatives(country,localName).map(fold),
        region: fold(city.adminCode || ""),
        label: region ? localName + ", " + region : localName,
        qualifiedLabel: selectable ? qualifiedLabel : null,
        population: city.population,
      };
    })
    .sort(
      (a, b) => b.population - a.population || a.label.localeCompare(b.label),
    );
  countryIndexes.set(country, index);
  return index;
}

export async function discoveryCityOptions(
  prefix: string,
  countryCode: string,
  disambiguate = false,
): Promise<string[]> {
  const country = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || prefix.length > 120) return [];
  // An empty picker starts with the largest selectable cities in this country.
  if (!prefix.trim()) {
    const cities = new Set<string>();
    for (const option of await sortedCities(country)) {
      const label = disambiguate ? option.qualifiedLabel : option.label;
      if (label) cities.add(label);
      if (cities.size === maxSuggestions) break;
    }
    return [...cities];
  }
  const [name, region, extra] = fold(prefix)
    .split(",")
    .map((s) => s.trim());
  if (
    name.length < 2 ||
    extra !== undefined ||
    (region &&
      (disambiguate
        ? !/^[a-z0-9-]{1,8}$/.test(region)
        : country !== "US" || !/^[a-z]{1,2}$/.test(region)))
  )
    return [];
  const options = await sortedCities(country);
  const exact = new Set<string>(),
    partial = new Set<string>();
  for (const option of options) {
    const label = disambiguate ? option.qualifiedLabel : option.label;
    if (
      !label ||
      !option.alternatives.some((term) => term.startsWith(name)) ||
      (region && !option.region.startsWith(region))
    )
      continue;
    if (option.alternatives.includes(name)) {
      exact.add(label);
      if (exact.size === maxSuggestions) break;
    } else if (partial.size < maxSuggestions) {
      partial.add(label);
    }
  }
  return [...exact, ...partial].slice(0, maxSuggestions);
}

type City = (typeof import("all-the-cities"))["default"][number];
type CityOption = {
  name: string;
  region: string;
  label: string;
  population: number;
};

const fold = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const maxSuggestions = 8;
const countryIndexes = new Map<string, CityOption[]>();
let grouped: Promise<Map<string, City[]>> | undefined;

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
  const index = records
    .map((city) => {
      const region =
        country === "US" && /^[A-Z]{2}$/.test(city.adminCode)
          ? city.adminCode
          : "";
      return {
        name: fold(city.name),
        region: region.toLowerCase(),
        label: region ? city.name + ", " + region : city.name,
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
): Promise<string[]> {
  const country = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || prefix.length > 120) return [];
  const [name, region, extra] = fold(prefix)
    .split(",")
    .map((s) => s.trim());
  if (
    name.length < 2 ||
    extra !== undefined ||
    (region && (country !== "US" || !/^[a-z]{1,2}$/.test(region)))
  )
    return [];
  const options = await sortedCities(country);
  const exact = new Set<string>(),
    partial = new Set<string>();
  for (const option of options) {
    if (
      !option.name.startsWith(name) ||
      (region && !option.region.startsWith(region))
    )
      continue;
    if (option.name === name) {
      exact.add(option.label);
      if (exact.size === maxSuggestions) break;
    } else if (partial.size < maxSuggestions) {
      partial.add(option.label);
    }
  }
  return [...exact, ...partial].slice(0, maxSuggestions);
}

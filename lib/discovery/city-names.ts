// GeoNames, local providers and public notices sometimes use different names
// for the same place. Only expand explicit, country-specific equivalents.
const cities: Record<string, string[][]> = {
  MX: [["Ciudad de México", "Mexico City", "CDMX"]],
  DE: [
    ["München", "Munich"],
    ["Köln", "Cologne"],
    ["Nürnberg", "Nuremberg"],
    ["Frankfurt am Main", "Frankfurt"],
  ],
  ES: [
    ["Sevilla", "Seville"],
    ["Zaragoza", "Saragossa"],
  ],
  PT: [["Lisboa", "Lisbon"]],
  IT: [
    ["Roma", "Rome"],
    ["Milano", "Milan"],
    ["Napoli", "Naples"],
    ["Torino", "Turin"],
    ["Genova", "Genoa"],
    ["Firenze", "Florence"],
    ["Venezia", "Venice"],
  ],
  PL: [
    ["Warszawa", "Warsaw"],
    ["Kraków", "Cracow"],
  ],
  AT: [["Wien", "Vienna"]],
  NL: [["Den Haag", "The Hague", "'s-Gravenhage"]],
  BE: [
    ["Brussel", "Brussels", "Bruxelles"],
    ["Antwerpen", "Antwerp", "Anvers"],
  ],
  TR: [["İstanbul", "Istanbul"]],
  BR: [["São Paulo", "Sao Paulo"]],
};

const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const index = new Map<string, string[]>();
for (const [country, sets] of Object.entries(cities))
  for (const set of sets)
    for (const name of set) index.set(country + "|" + normalize(name), set);

export function localCity(country: string, name: string) {
  return index.get(country + "|" + normalize(name))?.[0] ?? name;
}
export function cityAlternatives(country: string, name: string) {
  return index.get(country + "|" + normalize(name)) ?? [name];
}

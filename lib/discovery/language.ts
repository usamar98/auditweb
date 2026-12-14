// Search language describes the target market, independent of the operator's browser.
export const languageCodes = [
  "en",
  "es",
  "pt",
  "fr",
  "de",
  "nl",
  "it",
  "pl",
  "tr",
  "id",
  "ar",
] as const;
export type SearchLanguage = (typeof languageCodes)[number];
export const languageLabels: Record<SearchLanguage, string> = {
  en: "English",
  es: "Español",
  pt: "Português",
  fr: "Français",
  de: "Deutsch",
  nl: "Nederlands",
  it: "Italiano",
  pl: "Polski",
  tr: "Türkçe",
  id: "Bahasa Indonesia",
  ar: "العربية",
};

const byCountry = new Map<string, SearchLanguage>();
function markets(language: SearchLanguage, countries: string) {
  for (const code of countries.split(" ")) byCountry.set(code, language);
}
markets("es", "ES MX AR BO CL CO CR CU DO EC SV GT HN NI PA PY PE PR UY VE GQ");
markets("pt", "BR PT AO CV GW MZ ST TL");
markets("fr", "FR MC LU SN CI BJ BF CD CG GA GN ML NE TG HT GP MQ RE GF NC PF");
markets("de", "DE AT CH LI");
markets("nl", "NL BE SR");
markets("it", "IT SM VA");
markets("pl", "PL");
markets("tr", "TR");
markets("id", "ID");
markets("ar", "MA DZ TN EG SA AE BH IQ JO KW LB LY OM PS QA SD SY YE MR");
export function marketLanguage(
  country: string,
  override?: SearchLanguage,
): SearchLanguage {
  return override ?? byCountry.get(country.toUpperCase()) ?? "en";
}

// The first term is the search phrase. Other terms are accepted as niche input
// and whole-phrase matches in buyer requests. Directory slugs stay language neutral.
type Terms = Record<SearchLanguage, string>;
const vocabulary = {
  roofing_contractor: {
    en: "Roofing|roofer|roofers|roofing contractors|roofing company|roofing companies",
    es: "empresa de techos|techadores|techador|empresa de tejados|tejados",
    pt: "empresa de telhados|telhadista|telhados",
    fr: "couvreur|couvreurs|entreprise de couverture",
    de: "Dachdecker|Dachdeckerei",
    nl: "dakdekker|dakdekkers",
    it: "rifacimento tetti|copritetto",
    pl: "dekarz|dekarze",
    tr: "çatı ustası",
    id: "jasa atap",
    ar: "شركة أسقف",
  },
  plumber: {
    en: "Plumbing|plumber|plumbers",
    es: "plomero|plomeros|fontanero|fontaneros|fontanería|plomería|gasfitero",
    pt: "encanador|encanadores|canalizador|canalizadores",
    fr: "plombier|plombiers|plomberie",
    de: "Klempner|Sanitärinstallateur",
    nl: "loodgieter|loodgieters",
    it: "idraulico|idraulici",
    pl: "hydraulik",
    tr: "su tesisatçısı",
    id: "tukang ledeng",
    ar: "سباك",
  },
  hvac_contractor: {
    en: "HVAC|heating and air conditioning|hvac contractors",
    es: "aire acondicionado|climatización",
    pt: "ar condicionado|climatização",
    fr: "climatisation|chauffagiste",
    de: "Klimatechnik|Heizungsbau",
    nl: "airconditioning",
    it: "climatizzazione",
    pl: "klimatyzacja",
    tr: "klima servisi",
    id: "servis AC",
    ar: "تكييف وتبريد",
  },
  landscaper: {
    en: "Landscaping|landscapers|landscaper|gardening",
    es: "jardinería|jardinero|paisajismo",
    pt: "jardinagem|paisagismo|jardineiro",
    fr: "paysagiste|jardinier",
    de: "Gartenbau|Landschaftsbau",
    nl: "hovenier",
    it: "giardiniere",
    pl: "usługi ogrodnicze",
    tr: "peyzaj",
    id: "jasa taman",
    ar: "تنسيق حدائق",
  },
  house_cleaning_service: {
    en: "Cleaning|cleaners|house cleaning|cleaning services",
    es: "empresa de limpieza|limpieza",
    pt: "empresa de limpeza|limpeza",
    fr: "entreprise de nettoyage|nettoyage",
    de: "Reinigungsfirma|Gebäudereinigung",
    nl: "schoonmaakbedrijf",
    it: "impresa di pulizie",
    pl: "firma sprzątająca",
    tr: "temizlik şirketi",
    id: "jasa kebersihan",
    ar: "شركة تنظيف",
  },
  electrician: {
    en: "Electricians|electrician|electrical",
    es: "electricista|electricistas",
    pt: "eletricista|eletricistas",
    fr: "électricien|électriciens",
    de: "Elektriker",
    nl: "elektricien",
    it: "elettricista",
    pl: "elektryk",
    tr: "elektrikçi",
    id: "tukang listrik",
    ar: "كهربائي",
  },
  dentist: {
    en: "Dentists|dentistry|dentist|dental|dental clinic|dental clinics",
    es: "dentista|dentistas|odontólogo|odontología|clínica dental|clínicas dentales",
    pt: "dentista|dentistas|odontologia|clínica odontológica|clínica dentária",
    fr: "dentiste|dentistes|cabinet dentaire",
    de: "Zahnarzt|Zahnärzte|Zahnarztpraxis",
    nl: "tandarts|tandartsen",
    it: "dentista|dentisti",
    pl: "dentysta|stomatolog",
    tr: "diş hekimi|diş kliniği",
    id: "dokter gigi",
    ar: "طبيب أسنان|عيادة أسنان",
  },
  hair_salon: {
    en: "Hair salons|salon|salons|beauty salons|hairdressers|hairdresser|beauty salon",
    es: "peluquería|peluquerías|salón de belleza",
    pt: "salão de beleza|cabeleireiro|cabeleireiros",
    fr: "salon de coiffure|coiffeur",
    de: "Friseur|Friseursalon",
    nl: "kapper|kapsalon",
    it: "parrucchiere",
    pl: "fryzjer",
    tr: "kuaför",
    id: "salon rambut",
    ar: "صالون تجميل",
  },
  restaurant: {
    en: "Restaurants|restaurant",
    es: "restaurante|restaurantes",
    pt: "restaurante|restaurantes",
    fr: "restaurant|restaurants",
    de: "Restaurant|Restaurants",
    nl: "restaurant|restaurants",
    it: "ristorante|ristoranti",
    pl: "restauracja|restauracje",
    tr: "restoran",
    id: "restoran|rumah makan",
    ar: "مطعم|مطاعم",
  },
  cafe: {
    en: "Cafes|cafe|coffee shops|coffee shop",
    es: "cafetería|cafeterías|café",
    pt: "cafeteria|cafeterias|café",
    fr: "café|cafés",
    de: "Café|Cafés",
    nl: "koffiebar|café",
    it: "caffetteria",
    pl: "kawiarnia",
    tr: "kafe",
    id: "kedai kopi",
    ar: "مقهى",
  },
  construction_company: {
    en: "Construction|builders|general contractors|builder|construction companies",
    es: "constructora|constructoras|construcción",
    pt: "construtora|construtoras|construção",
    fr: "entreprise de construction|bâtiment",
    de: "Bauunternehmen|Baufirma",
    nl: "bouwbedrijf",
    it: "impresa edile",
    pl: "firma budowlana",
    tr: "inşaat firması",
    id: "perusahaan konstruksi",
    ar: "شركة مقاولات",
  },
  auto_repair_shop: {
    en: "Auto repair|mechanics|mechanic|car repair",
    es: "taller mecánico|talleres mecánicos|mecánico",
    pt: "oficina mecânica|oficina automóvel|mecânico",
    fr: "garage automobile|garagiste",
    de: "Autowerkstatt",
    nl: "autogarage",
    it: "autofficina",
    pl: "warsztat samochodowy",
    tr: "oto tamir",
    id: "bengkel mobil",
    ar: "ورشة سيارات",
  },
  lawyer: {
    en: "Law firms|law firm|lawyers|lawyer|attorney|attorneys",
    es: "abogado|abogados|bufete de abogados",
    pt: "advogado|advogados|advocacia",
    fr: "avocat|avocats|cabinet d’avocats",
    de: "Rechtsanwalt|Rechtsanwälte|Anwaltskanzlei",
    nl: "advocaat|advocaten",
    it: "avvocato|avvocati",
    pl: "adwokat|prawnik",
    tr: "avukat",
    id: "pengacara",
    ar: "محامي",
  },
  gym: {
    en: "Gyms|gym|fitness",
    es: "gimnasio|gimnasios",
    pt: "academia|academias|ginásio",
    fr: "salle de sport",
    de: "Fitnessstudio",
    nl: "sportschool",
    it: "palestra",
    pl: "siłownia",
    tr: "spor salonu",
    id: "pusat kebugaran",
    ar: "صالة رياضية",
  },
  bakery: {
    en: "Bakeries|bakery",
    es: "panadería|panaderías",
    pt: "padaria|padarias",
    fr: "boulangerie|boulangeries",
    de: "Bäckerei|Bäckereien",
    nl: "bakkerij",
    it: "panificio",
    pl: "piekarnia",
    tr: "fırın",
    id: "toko roti",
    ar: "مخبز",
  },
  clothing_store: {
    en: "Clothing stores|clothing store|clothes shops",
    es: "tienda de ropa|tiendas de ropa",
    pt: "loja de roupas|loja de roupa|lojas de roupas",
    fr: "magasin de vêtements",
    de: "Bekleidungsgeschäft",
    nl: "kledingwinkel",
    it: "negozio di abbigliamento",
    pl: "sklep odzieżowy",
    tr: "giyim mağazası",
    id: "toko pakaian",
    ar: "محل ملابس",
  },
} satisfies Record<string, Terms>;
export type NicheKey = keyof typeof vocabulary;
export const nicheKeys = Object.keys(vocabulary) as NicheKey[];
export const nicheNames = nicheKeys.map(
  (key) => vocabulary[key].en.split("|")[0],
);

const normalized = (term: string) =>
  term
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[_\s]+/g, " ")
    .trim()
    .toLowerCase();
const aliases = new Map<string, NicheKey>();
for (const key of nicheKeys) {
  aliases.set(normalized(key), key);
  for (const localized of Object.values(vocabulary[key]))
    for (const term of localized.split("|")) aliases.set(normalized(term), key);
}
export function nicheKey(industry: string) {
  return aliases.get(normalized(industry));
}

const regionalTerms: Record<string, Partial<Record<NicheKey, string>>> = {
  ES: { plumber: "fontanero", roofing_contractor: "empresa de tejados" },
  PE: { plumber: "gasfitero" },
  PT: {
    plumber: "canalizador",
    gym: "ginásio",
    clothing_store: "loja de roupa",
    cafe: "café",
    auto_repair_shop: "oficina automóvel",
  },
};

export function localTerms(key: NicheKey, language: SearchLanguage) {
  return vocabulary[key][language].split("|");
}

export function searchPhrase(
  industry: string,
  country: string,
  override?: SearchLanguage,
) {
  const language = marketLanguage(country, override);
  const key = nicheKey(industry);
  const original = industry.trim();
  if (!key) return original;
  const terms = localTerms(key, language);
  if (
    language === "en" &&
    (terms.some((term) => normalized(term) === normalized(original)) ||
      normalized(key) === normalized(original))
  )
    return original;
  return (
    (language === marketLanguage(country) && regionalTerms[country]?.[key]) ||
    terms[0]
  );
}

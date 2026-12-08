/**
 * ONL-35: Bangladesh's administrative divisions and their districts (zila), for structured
 * delivery addresses: division → district → upazila/thana → union/area → postcode, with a
 * landmark. Upazilas, unions and areas are typed (too many and too changeable to list).
 */
export const BD_DIVISIONS = {
  Barishal: ["Barguna", "Barishal", "Bhola", "Jhalokati", "Patuakhali", "Pirojpur"],
  Chattogram: [
    "Bandarban",
    "Brahmanbaria",
    "Chandpur",
    "Chattogram",
    "Cox's Bazar",
    "Cumilla",
    "Feni",
    "Khagrachhari",
    "Lakshmipur",
    "Noakhali",
    "Rangamati",
  ],
  Dhaka: [
    "Dhaka",
    "Faridpur",
    "Gazipur",
    "Gopalganj",
    "Kishoreganj",
    "Madaripur",
    "Manikganj",
    "Munshiganj",
    "Narayanganj",
    "Narsingdi",
    "Rajbari",
    "Shariatpur",
    "Tangail",
  ],
  Khulna: [
    "Bagerhat",
    "Chuadanga",
    "Jashore",
    "Jhenaidah",
    "Khulna",
    "Kushtia",
    "Magura",
    "Meherpur",
    "Narail",
    "Satkhira",
  ],
  Mymensingh: ["Jamalpur", "Mymensingh", "Netrokona", "Sherpur"],
  Rajshahi: [
    "Bogura",
    "Chapai Nawabganj",
    "Joypurhat",
    "Naogaon",
    "Natore",
    "Pabna",
    "Rajshahi",
    "Sirajganj",
  ],
  Rangpur: [
    "Dinajpur",
    "Gaibandha",
    "Kurigram",
    "Lalmonirhat",
    "Nilphamari",
    "Panchagarh",
    "Rangpur",
    "Thakurgaon",
  ],
  Sylhet: ["Habiganj", "Moulvibazar", "Sunamganj", "Sylhet"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type BdDivision = keyof typeof BD_DIVISIONS;
export const BD_DIVISION_NAMES = Object.keys(BD_DIVISIONS) as [BdDivision, ...BdDivision[]];

/** Every district, alphabetical. */
export const BD_DISTRICTS: readonly string[] = Object.values(BD_DIVISIONS)
  .flat()
  .sort((a, b) => a.localeCompare(b));

export function districtsOf(division: BdDivision): readonly string[] {
  return BD_DIVISIONS[division];
}

/** The division a district belongs to (exact name), or null. */
export function divisionOfDistrict(district: string): BdDivision | null {
  for (const division of BD_DIVISION_NAMES) {
    if ((BD_DIVISIONS[division] as readonly string[]).includes(district)) return division;
  }
  return null;
}

/**
 * INT-15 (D-216): older and alternative spellings map services and couriers still use, to the
 * official names above (lower case, spaces and punctuation removed).
 */
const BD_PLACE_ALIASES: Readonly<Record<string, string>> = {
  barisal: "Barishal",
  chittagong: "Chattogram",
  chattagram: "Chattogram",
  comilla: "Cumilla",
  coxsbazar: "Cox's Bazar",
  jessore: "Jashore",
  bogra: "Bogura",
  chapainawabganj: "Chapai Nawabganj",
  nawabganj: "Chapai Nawabganj",
  jhalakati: "Jhalokati",
  khagrachari: "Khagrachhari",
  laxmipur: "Lakshmipur",
  maulvibazar: "Moulvibazar",
  moulvibazaar: "Moulvibazar",
  netrakona: "Netrokona",
  narshingdi: "Narsingdi",
  jhenaidaha: "Jhenaidah",
  hobiganj: "Habiganj",
  sunamgonj: "Sunamganj",
  kishorganj: "Kishoreganj",
  munsiganj: "Munshiganj",
  gopalgonj: "Gopalganj",
  narayangonj: "Narayanganj",
};

// Strips what is not a letter so "Cox's Bazar", "coxs-bazar" and "COXS BAZAR" compare equal.
// Matches "'", " " and "-" in "Cox's Bazar-"; keeps "a".
// https://regex101.com/?regex=%5B%5Ea-z%5D&testString=cox's%20bazar-
const placeKey = (name: string): string => name.toLowerCase().replace(/[^a-z]/g, "");

const DISTRICT_BY_KEY = new Map(BD_DISTRICTS.map((name) => [placeKey(name), name]));
const DIVISION_BY_KEY = new Map(BD_DIVISION_NAMES.map((name) => [placeKey(name), name]));

/** The official district name for a spelling ("Bogra", "chittagong district" → …), or null. */
export function canonicalDistrict(name: string | null | undefined): string | null {
  if (!name) return null;
  // Drops a trailing " District": matches " District" in "Bogra District"; not in "Districtpur".
  // https://regex101.com/?regex=%5Cs%2Bdistrict%24&flags=i&testString=Bogra%20District
  const key = placeKey(name.replace(/\s+district$/i, ""));
  return DISTRICT_BY_KEY.get(key) ?? BD_PLACE_ALIASES[key] ?? null;
}

/** The official division name for a spelling ("Chittagong" → Chattogram), or null. */
export function canonicalDivision(name: string | null | undefined): BdDivision | null {
  if (!name) return null;
  // Drops a trailing " Division": matches " Division" in "Dhaka Division"; not in "Divisional".
  // https://regex101.com/?regex=%5Cs%2Bdivision%24&flags=i&testString=Dhaka%20Division
  const key = placeKey(name.replace(/\s+division$/i, ""));
  const official = DIVISION_BY_KEY.get(key) ?? BD_PLACE_ALIASES[key];
  return official && DIVISION_BY_KEY.has(placeKey(official)) ? (official as BdDivision) : null;
}

/** One line for labels, SMS and the rider: "House 4, Road 2, College Road, Sadar, Tangail 1900". */
export function formatBdAddress(address: {
  line: string;
  area: string;
  upazila?: string | undefined;
  district?: string | undefined;
  postcode?: string | undefined;
  landmark?: string | undefined;
}): string {
  const place = [address.district, address.postcode].filter(Boolean).join(" ");
  const parts = [address.line, address.area, address.upazila, place].filter(
    (part): part is string => Boolean(part),
  );
  const unique = parts.filter((part, index) => parts.indexOf(part) === index);
  return `${unique.join(", ")}${address.landmark ? ` (near ${address.landmark})` : ""}`;
}

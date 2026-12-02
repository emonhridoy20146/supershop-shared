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

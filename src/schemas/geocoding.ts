/**
 * Geocoding of Bangladeshi addresses with their administrative levels (task 7.E17, INT-15,
 * D-216): Barikoi reads a typed address into a point, division, district, upazila (thana),
 * union, area and postcode. The result is kept beside the customer's address, never over it:
 * the address the customer typed is what the order was priced on.
 */
import { z } from "zod";
import type { BdDivision } from "../bd-address";
import type { GeoPoint } from "../geo";
import { type GEOCODERS } from "../constants/geocoding";
export { GEOCODERS } from "../constants/geocoding";
export type Geocoder = (typeof GEOCODERS)[number];

const ADDRESS_MIN = 5;
const ADDRESS_MAX = 300;

export const geocodeAddressBodySchema = z.strictObject({
  /** The address as typed: "House 12, Road 3, Mirpur 10, Dhaka". */
  address: z.string().trim().min(ADDRESS_MIN).max(ADDRESS_MAX),
  /** Ask the service again even when this address was read in the last days. */
  fresh: z.boolean().default(false),
});

export interface GeocodedAddressDto {
  readonly provider: Geocoder;
  /** The address the service understood, in its words. */
  readonly formatted: string | null;
  readonly location: GeoPoint | null;
  readonly division: BdDivision | null;
  /** One of the 64 official district names (other spellings are mapped), or null. */
  readonly district: string | null;
  readonly upazila: string | null;
  readonly union: string | null;
  readonly area: string | null;
  readonly postcode: string | null;
  /** How sure the service is, basis points (0–10000); null when it does not say. */
  readonly confidenceBp: number | null;
  /** The service read every level down to the area. */
  readonly complete: boolean;
  readonly geocodedAt: string;
}

/** `POST /maps/geocode`: the result, and whether a stored answer was reused. */
export interface GeocodeResultDto {
  readonly result: GeocodedAddressDto | null;
  readonly cached: boolean;
}

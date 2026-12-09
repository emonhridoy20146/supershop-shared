/**
 * Zod-free constants of `schemas/courier-locations.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/courier-locations.ts` re-exports them.
 */
import type { CourierLocationLevel, CourierRiskLevel } from "../schemas/courier-locations";
import type { CourierProvider } from "../schemas/integrations";

export const COURIER_LOCATION_LEVELS = ["city", "zone", "area"] as const;

export const COURIER_LOCATION_LEVEL_LABELS: Readonly<Record<CourierLocationLevel, string>> = {
  city: "City / district",
  zone: "Zone / thana",
  area: "Area",
};

/** The location ids each courier needs on a booking (none: it reads the address text). */
export const COURIER_LOCATION_NEEDS: Readonly<
  Record<CourierProvider, readonly CourierLocationLevel[]>
> = {
  pathao: ["city", "zone"],
  steadfast: [],
  redx: ["area"],
  paperfly: [],
  ecourier: ["city", "zone", "area"],
};

// Customer-phone risk check (INT-13) ------------------------------------------------------------

export const COURIER_RISK_LEVELS = ["low", "medium", "high", "unknown"] as const;

export const COURIER_RISK_LEVEL_LABELS: Readonly<Record<CourierRiskLevel, string>> = {
  low: "Low risk",
  medium: "Some returns",
  high: "High risk: many parcels refused",
  unknown: "No courier history",
};

const BP = 10_000;

const MEDIUM_BELOW_BP = 9000;

/**
 * The level of a delivery record. Fewer parcels than `minParcels` is unknown; below
 * `highBelowBp` delivered is high risk; below 90 % some risk. Integer arithmetic only.
 */
export function courierRiskLevel(
  record: { readonly parcels: number; readonly delivered: number },
  config: { readonly highBelowBp: number; readonly minParcels: number },
): { readonly level: CourierRiskLevel; readonly successBp: number | null } {
  if (record.parcels <= 0) return { level: "unknown", successBp: null };
  const delivered = Math.min(Math.max(record.delivered, 0), record.parcels);
  const successBp = Math.floor((delivered * BP) / record.parcels);
  if (record.parcels < config.minParcels) return { level: "unknown", successBp };
  if (successBp < config.highBelowBp) return { level: "high", successBp };
  return { level: successBp < MEDIUM_BELOW_BP ? "medium" : "low", successBp };
}

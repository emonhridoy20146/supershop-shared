/**
 * Courier location mapping and the customer-phone risk check (task 7.E17, INT-13, INT-14, D-215).
 * Couriers address parcels by their own city / zone / area ids; each courier's list is pulled
 * from its API (or imported from its file) and our districts, upazilas and areas are mapped to
 * it once. eCourier's phone check gives a customer's past delivery record before a COD parcel.
 */
import { z } from "zod";
import { bdPhoneSchema, idSchema, listQuerySchema, textSchema } from "./common";
import { BD_DISTRICTS } from "../bd-address";
import { COURIER_PROVIDERS, type CourierProvider } from "./integrations";

export const COURIER_LOCATION_LEVELS = ["city", "zone", "area"] as const;
export type CourierLocationLevel = (typeof COURIER_LOCATION_LEVELS)[number];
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

const NAME_MAX = 120;
const ID_MAX = 60;
const POSTCODE_MAX = 10;
/** Per request (the API takes 1 MB bodies): larger files are sent in parts. */
const IMPORT_MAX_ROWS = 5000;

const externalIdSchema = z.string().trim().min(1).max(ID_MAX);

export const courierLocationListQuerySchema = listQuerySchema({
  sort: ["name"],
  defaultSort: "name",
  filters: {
    courier: z.enum(COURIER_PROVIDERS),
    level: z.enum(COURIER_LOCATION_LEVELS).optional(),
    /** The parent's courier id: zones of a city, areas of a zone. */
    parentId: externalIdSchema.optional(),
  },
});

export const syncCourierLocationsBodySchema = z.strictObject({
  courier: z.enum(COURIER_PROVIDERS),
});

/** A courier's location file (when its API has no list): rows not in it are switched off. */
export const importCourierLocationsBodySchema = z
  .strictObject({
    courier: z.enum(COURIER_PROVIDERS),
    rows: z
      .array(
        z.strictObject({
          level: z.enum(COURIER_LOCATION_LEVELS),
          externalId: externalIdSchema,
          name: textSchema(NAME_MAX),
          parentId: externalIdSchema.nullable().default(null),
          postcode: z.string().trim().max(POSTCODE_MAX).nullable().default(null),
        }),
      )
      .min(1)
      .max(IMPORT_MAX_ROWS),
  })
  .superRefine((body, ctx) => {
    const seen = new Set<string>();
    body.rows.forEach((row, index) => {
      const key = `${row.level}|${row.externalId}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: "Listed twice",
          path: ["rows", index, "externalId"],
        });
      }
      seen.add(key);
      if (row.level !== "city" && row.parentId === null) {
        ctx.addIssue({
          code: "custom",
          message: "Give its parent",
          path: ["rows", index, "parentId"],
        });
      }
    });
  });

const placeSchema = z.string().trim().min(1).max(NAME_MAX);

/**
 * Our place → the courier's ids. District alone covers the district; with an upazila, that
 * upazila; with an area too, that area. The most specific mapping wins.
 */
export const courierLocationMapBodySchema = z
  .strictObject({
    courier: z.enum(COURIER_PROVIDERS),
    district: z.enum(BD_DISTRICTS as [string, ...string[]]),
    upazila: placeSchema.nullable().default(null),
    area: placeSchema.nullable().default(null),
    cityId: externalIdSchema.nullable().default(null),
    zoneId: externalIdSchema.nullable().default(null),
    areaId: externalIdSchema.nullable().default(null),
  })
  .refine((body) => body.area === null || body.upazila !== null, {
    error: "Give the upazila of the area",
    path: ["upazila"],
  })
  .refine((body) => body.cityId !== null || body.zoneId !== null || body.areaId !== null, {
    error: "Choose at least one of the courier's locations",
    path: ["cityId"],
  });

export const courierLocationMapListQuerySchema = listQuerySchema({
  sort: ["district", "updatedAt"],
  defaultSort: "district",
  filters: { courier: z.enum(COURIER_PROVIDERS).optional() },
});

export const courierLocationGapQuerySchema = z.strictObject({
  courier: z.enum(COURIER_PROVIDERS),
  /** Addresses of orders placed within this many days. */
  days: z.coerce.number().int().min(1).max(365).default(90),
});

export const courierLocationResolveQuerySchema = z.strictObject({
  courier: z.enum(COURIER_PROVIDERS),
  district: placeSchema,
  upazila: placeSchema.optional(),
  area: placeSchema.optional(),
});

export interface CourierLocationDto {
  readonly courier: CourierProvider;
  readonly level: CourierLocationLevel;
  readonly externalId: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly postcode: string | null;
  readonly isActive: boolean;
  readonly syncedAt: string;
}

export interface CourierLocationSyncResultDto {
  readonly courier: CourierProvider;
  readonly added: number;
  readonly updated: number;
  /** In our list before but not in the courier's any more: switched off, never deleted. */
  readonly deactivated: number;
}

type LocationRef = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
} | null;

export interface CourierLocationMapDto {
  readonly id: string;
  readonly courier: CourierProvider;
  readonly district: string;
  readonly upazila: string | null;
  readonly area: string | null;
  readonly city: LocationRef;
  readonly zone: LocationRef;
  readonly courierArea: LocationRef;
  readonly updatedAt: string;
}

/** The ids a booking would get for a place, and from which mapping. */
export interface CourierLocationResolvedDto {
  readonly courier: CourierProvider;
  readonly mapId: string | null;
  readonly cityId: string | null;
  readonly zoneId: string | null;
  readonly areaId: string | null;
  /** Levels the courier needs that this place does not map to yet. */
  readonly missing: readonly CourierLocationLevel[];
}

/** A place our recent orders went to that has no (complete) mapping for the courier. */
export interface CourierLocationGapDto {
  readonly district: string;
  readonly upazila: string | null;
  readonly area: string | null;
  readonly orders: number;
  readonly missing: readonly CourierLocationLevel[];
}

// Customer-phone risk check (INT-13) ------------------------------------------------------------

export const COURIER_RISK_LEVELS = ["low", "medium", "high", "unknown"] as const;
export type CourierRiskLevel = (typeof COURIER_RISK_LEVELS)[number];
export const COURIER_RISK_LEVEL_LABELS: Readonly<Record<CourierRiskLevel, string>> = {
  low: "Low risk",
  medium: "Some returns",
  high: "High risk: many parcels refused",
  unknown: "No courier history",
};

export const courierRiskCheckBodySchema = z.strictObject({
  /** The branch asking (its setting decides the thresholds). */
  branchId: idSchema,
  /** A Bangladeshi mobile number, normalised to 01XXXXXXXXX. */
  phone: bdPhoneSchema,
  /** Run the check again even when a recent one is on file. */
  fresh: z.boolean().default(false),
});

export interface CourierRiskCheckDto {
  readonly id: string;
  /** The service that answered (eCourier). */
  readonly provider: CourierProvider;
  /** The number with its middle digits hidden. */
  readonly phone: string;
  readonly level: CourierRiskLevel;
  readonly parcels: number;
  readonly delivered: number;
  readonly returned: number;
  /** Delivered ÷ parcels, in basis points; null with no history. */
  readonly successBp: number | null;
  readonly note: string | null;
  readonly checkedAt: string;
  /** True when a check from the last hours was reused. */
  readonly cached: boolean;
}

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

export const courierRiskConfigSchema = z.strictObject({
  /** Check the customer's phone before a cash-on-delivery parcel is booked. */
  enabled: z.boolean(),
  /** Delivered share below which the record is high risk (basis points, 1000–9500). */
  highBelowBp: z.int().min(1000).max(9500),
  /** Parcels needed before a record counts (fewer: unknown). */
  minParcels: z.int().min(1).max(50),
  /** A check this recent is reused (hours, 0 = always ask). */
  reuseHours: z.int().min(0).max(168),
});

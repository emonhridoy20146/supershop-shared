/**
 * Storefront set-up from the back office (ONL-02, ONL-03, ONL-13; tasks 5.7/5.8): delivery zones
 * and slots per branch, banners and featured products, plus the public shop details and the
 * signed-in customer's account summary on the storefront.
 */
import { z } from "zod";
import { geoPolygonSchema, type GeoPolygon } from "../geo";
import { paisa } from "../money";
import {
  booleanQuerySchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  nonNegativePaisaSchema,
  textSchema,
} from "./common";
import { BANNER_PLACEMENTS, WEEKDAYS, type BannerPlacement } from "./orders";
import type { FileRefDto } from "./org";
import { timeOfDaySchema } from "./promotions";
import type { StoreLegalDto } from "./store";
import {
  BANNER_STATES,
  MAX_FEATURED_PRODUCTS,
  MAX_SLOT_CUTOFF_MINUTES,
  MAX_ZONE_AREAS,
  MAX_ZONE_POSTCODES,
} from "../constants/storefront";
export {
  BANNER_STATES,
  MAX_FEATURED_PRODUCTS,
  MAX_SLOT_CUTOFF_MINUTES,
  MAX_ZONE_AREAS,
  MAX_ZONE_POSTCODES,
  bannerState,
} from "../constants/storefront";

export interface StorefrontBranchRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

// ---------------------------------------------------------------------------------------------
// Delivery zones (ONL-03)

/** Areas and postcodes a zone serves; matched case-insensitively, each listed once. */
const zoneTermsSchema = (label: string, max: number) =>
  z
    .array(textSchema(80))
    .max(max, { error: `At most ${max} ${label}` })
    .refine(
      (values) => new Set(values.map((value) => value.trim().toLowerCase())).size === values.length,
      { error: `An entry is listed twice` },
    );

const zoneShape = {
  name: textSchema(80),
  areas: zoneTermsSchema("areas", MAX_ZONE_AREAS),
  postcodes: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\d{4}$/, { error: "A postcode has four digits" }),
    )
    .max(MAX_ZONE_POSTCODES, { error: `At most ${MAX_ZONE_POSTCODES} postcodes` })
    .refine((values) => new Set(values).size === values.length, {
      error: "A postcode is listed twice",
    }),
  feePaisa: nonNegativePaisaSchema,
  minOrderPaisa: nonNegativePaisaSchema,
  sortOrder: z.int().min(0).max(9999),
  /** ONL-21: express delivery in this zone (surcharge on top of the fee, within the minutes). */
  expressEnabled: z.boolean(),
  expressSurchargePaisa: nonNegativePaisaSchema,
  expressMinutes: z.int().min(15).max(720),
  nextDayEnabled: z.boolean(),
  /** INT-11 (D-171): the zone drawn on the map; a pinned address inside it is served here. */
  polygon: geoPolygonSchema.nullable(),
};

const servesSomewhere = (zone: {
  areas?: readonly string[] | undefined;
  postcodes?: readonly string[] | undefined;
  polygon?: readonly unknown[] | null | undefined;
}) =>
  (zone.polygon !== undefined && zone.polygon !== null) ||
  zone.areas === undefined ||
  zone.postcodes === undefined ||
  zone.areas.length + zone.postcodes.length > 0;

export const createDeliveryZoneBodySchema = z
  .strictObject({
    id: idSchema.optional(),
    branchId: idSchema,
    ...zoneShape,
    minOrderPaisa: zoneShape.minOrderPaisa.default(paisa(0)),
    sortOrder: zoneShape.sortOrder.default(0),
    expressEnabled: zoneShape.expressEnabled.default(false),
    expressSurchargePaisa: zoneShape.expressSurchargePaisa.default(paisa(0)),
    expressMinutes: zoneShape.expressMinutes.default(60),
    nextDayEnabled: zoneShape.nextDayEnabled.default(true),
    polygon: zoneShape.polygon.default(null),
  })
  .refine(servesSomewhere, {
    error: "List at least one area or postcode, or draw the zone",
    path: ["areas"],
  });
export type CreateDeliveryZoneBody = z.infer<typeof createDeliveryZoneBodySchema>;

export const updateDeliveryZoneBodySchema = z
  .strictObject({
    name: zoneShape.name.optional(),
    areas: zoneShape.areas.optional(),
    postcodes: zoneShape.postcodes.optional(),
    feePaisa: zoneShape.feePaisa.optional(),
    minOrderPaisa: zoneShape.minOrderPaisa.optional(),
    sortOrder: zoneShape.sortOrder.optional(),
    expressEnabled: zoneShape.expressEnabled.optional(),
    expressSurchargePaisa: zoneShape.expressSurchargePaisa.optional(),
    expressMinutes: zoneShape.expressMinutes.optional(),
    nextDayEnabled: zoneShape.nextDayEnabled.optional(),
    polygon: zoneShape.polygon.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(servesSomewhere, {
    error: "List at least one area or postcode, or draw the zone",
    path: ["areas"],
  });
export type UpdateDeliveryZoneBody = z.infer<typeof updateDeliveryZoneBodySchema>;

export const deliverySetupQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  isActive: booleanQuerySchema.optional(),
});

export interface DeliveryZoneDto {
  readonly id: string;
  readonly branch: StorefrontBranchRefDto;
  readonly name: string;
  readonly areas: readonly string[];
  readonly postcodes: readonly string[];
  readonly feePaisa: number;
  readonly minOrderPaisa: number;
  readonly sortOrder: number;
  /** ONL-21. Always set by the API. */
  readonly expressEnabled?: boolean;
  readonly expressSurchargePaisa?: number;
  readonly expressMinutes?: number;
  readonly nextDayEnabled?: boolean;
  /** INT-11 (D-171). Always set by the API. */
  readonly polygon?: GeoPolygon | null;
  readonly isActive: boolean;
  /** Orders to this zone not yet delivered, cancelled or returned. */
  readonly openOrders: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const slotShape = {
  weekday: z.union(WEEKDAYS.map((day) => z.literal(day))),
  startTime: timeOfDaySchema,
  endTime: timeOfDaySchema,
  capacity: z.int().min(1).max(10_000),
  cutoffMinutes: z.int().min(0).max(MAX_SLOT_CUTOFF_MINUTES),
};

const endsAfterStart = (slot: { startTime?: string | undefined; endTime?: string | undefined }) =>
  slot.startTime === undefined || slot.endTime === undefined || slot.endTime > slot.startTime;

export const createDeliverySlotBodySchema = z
  .strictObject({
    id: idSchema.optional(),
    branchId: idSchema,
    ...slotShape,
    cutoffMinutes: slotShape.cutoffMinutes.default(60),
  })
  .refine(endsAfterStart, { error: "The slot must end after it starts", path: ["endTime"] });
export type CreateDeliverySlotBody = z.infer<typeof createDeliverySlotBodySchema>;

/**
 * The window (weekday and times) of a slot that open orders are booked into cannot change; add a
 * new slot and deactivate this one instead. Capacity and cut-off can always change.
 */
export const updateDeliverySlotBodySchema = z
  .strictObject({
    weekday: slotShape.weekday.optional(),
    startTime: slotShape.startTime.optional(),
    endTime: slotShape.endTime.optional(),
    capacity: slotShape.capacity.optional(),
    cutoffMinutes: slotShape.cutoffMinutes.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(endsAfterStart, { error: "The slot must end after it starts", path: ["endTime"] });
export type UpdateDeliverySlotBody = z.infer<typeof updateDeliverySlotBodySchema>;

export interface DeliverySlotDto {
  readonly id: string;
  readonly branch: StorefrontBranchRefDto;
  readonly weekday: number;
  /** `HH:MM`, Asia/Dhaka. */
  readonly startTime: string;
  readonly endTime: string;
  readonly capacity: number;
  readonly cutoffMinutes: number;
  readonly isActive: boolean;
  /** Open orders booked into the slot on a date from today on. */
  readonly openOrders: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Banners (ONL-13)

/**
 * A path on the storefront (`/c/rice`) or an https address. Browsers read `\` as `/`, so a
 * backslash anywhere is refused: `/\evil.com` would otherwise leave the shop (8.4).
 * Path matches "/c/rice"; rejects "//evil.com", "/\\evil.com". https://regex101.com/?regex=%5E%5C%2F%28%3F%21%5B%2F%5C%5C%5D%29%5B%5E%5Cs%5C%5C%5D%2A%24&testString=%2Fc%2Frice%0A%2F%2Fevil.com%0A%2F%5Cevil.com
 * Address matches "https://example.com/a"; rejects "https://\\evil.com". https://regex101.com/?regex=%5Ehttps%3A%5C%2F%5C%2F%5B%5E%5Cs%2F%5C%5C%5D%2B%5B%5E%5Cs%5C%5C%5D%2A%24&testString=https%3A%2F%2Fexample.com%2Fa%0Ahttps%3A%2F%2F%5Cevil.com
 */
const STORE_PATH = /^\/(?![/\\])[^\s\\]*$/;
const HTTPS_ADDRESS = /^https:\/\/[^\s/\\]+[^\s\\]*$/;

export const bannerLinkSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => STORE_PATH.test(value) || HTTPS_ADDRESS.test(value), {
    error: "Use a storefront path such as /c/rice or an https:// address",
  });

const bannerWindowOk = (banner: {
  startsAt?: string | null | undefined;
  endsAt?: string | null | undefined;
}) => !banner.startsAt || !banner.endsAt || Date.parse(banner.endsAt) > Date.parse(banner.startsAt);

export const createBannerBodySchema = z
  .strictObject({
    id: idSchema.optional(),
    title: textSchema(120),
    imageFileId: idSchema,
    link: bannerLinkSchema.nullable().default(null),
    placement: z.enum(BANNER_PLACEMENTS),
    sortOrder: z.int().min(0).max(9999).default(0),
    startsAt: instantSchema.nullable().default(null),
    endsAt: instantSchema.nullable().default(null),
  })
  .refine(bannerWindowOk, { error: "The banner must end after it starts", path: ["endsAt"] });
export type CreateBannerBody = z.infer<typeof createBannerBodySchema>;

export const updateBannerBodySchema = z
  .strictObject({
    title: textSchema(120).optional(),
    imageFileId: idSchema.optional(),
    link: bannerLinkSchema.nullable().optional(),
    placement: z.enum(BANNER_PLACEMENTS).optional(),
    sortOrder: z.int().min(0).max(9999).optional(),
    startsAt: instantSchema.nullable().optional(),
    endsAt: instantSchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(bannerWindowOk, { error: "The banner must end after it starts", path: ["endsAt"] });
export type UpdateBannerBody = z.infer<typeof updateBannerBodySchema>;
export type BannerState = (typeof BANNER_STATES)[number];

export const bannerListQuerySchema = z.strictObject({
  placement: z.enum(BANNER_PLACEMENTS).optional(),
  state: z.enum(BANNER_STATES).optional(),
});

export interface BannerDto {
  readonly id: string;
  readonly title: string;
  readonly image: FileRefDto;
  readonly link: string | null;
  readonly placement: BannerPlacement;
  readonly sortOrder: number;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly state: BannerState;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** What the storefront and the customer display show. */
export interface StoreBannerDto {
  readonly id: string;
  readonly title: string;
  readonly imageUrl: string;
  readonly link: string | null;
  readonly placement: BannerPlacement;
}

export const storeBannerQuerySchema = z.strictObject({
  placement: z.enum(BANNER_PLACEMENTS).default("store_home"),
});

/** Replaces the whole ordered list; the first product shows first. */
export const putFeaturedProductsBodySchema = z.strictObject({
  productIds: z
    .array(idSchema)
    .max(MAX_FEATURED_PRODUCTS, { error: `At most ${MAX_FEATURED_PRODUCTS} featured products` })
    .refine((ids) => new Set(ids).size === ids.length, { error: "A product is listed twice" }),
});
export type PutFeaturedProductsBody = z.infer<typeof putFeaturedProductsBodySchema>;

export interface FeaturedProductDto {
  readonly productId: string;
  readonly name: string;
  readonly slug: string;
  readonly imageUrl: string | null;
  readonly sortOrder: number;
  /** False when the product is no longer active or not sold online: the storefront skips it. */
  readonly shownOnline: boolean;
}

// ---------------------------------------------------------------------------------------------
// Public shop details and the customer's account

/** The shop as the storefront header and footer show it, before anyone signs in. */
export interface StoreInfoDto {
  readonly name: string;
  readonly logoUrl: string | null;
  readonly address: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly website: string | null;
  /** ONL-34: trade licence, VAT registration, TIN, DBID and published terms. Always set by the API. */
  readonly legal?: StoreLegalDto;
}

export interface StoreAccountDto {
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  };
  /** CUS-03 / ONL-11. `enabled` false when the loyalty programme is switched off. */
  readonly points: {
    readonly enabled: boolean;
    readonly balance: number;
    readonly expiringSoon: number;
    readonly nextExpiryOn: string | null;
    /** What one point pays at checkout. */
    readonly redeemValuePaisa: number;
    /** Points are redeemed in multiples of this. */
    readonly minRedeemPoints: number;
  };
  /** ONL-11: approved credit customers may pay on account. Null when they have no credit account. */
  readonly credit: {
    readonly onHold: boolean;
    readonly limitPaisa: number;
    readonly balancePaisa: number;
    readonly availablePaisa: number;
  } | null;
  /**
   * MKT-01: the membership tier, from the same evaluation as `CustomerTierDto`. `enabled` false
   * when no tier is active. Always set by the API.
   */
  readonly membership?: {
    readonly enabled: boolean;
    readonly tier: {
      readonly name: string;
      readonly earnMultiplierBp: number;
      readonly benefits: string | null;
    } | null;
    readonly since: string | null;
    readonly validUntil: string | null;
    readonly qualifyingSpendPaisa: number;
    readonly windowMonths: number;
    readonly next: {
      readonly name: string;
      readonly spendNeededPaisa: number;
      readonly earnMultiplierBp: number;
      readonly benefits: string | null;
    } | null;
  };
}

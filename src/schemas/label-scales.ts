/**
 * Label-printing scales (task 7.E17, INT-12, D-217). The platform is the only source of PLUs: a
 * scale holds exactly the SKUs that have a scale code and are on sale at its branch (optionally
 * limited to some categories), at the till's regular price. A bridge program on the shop's
 * network pulls the whole PLU list of each scale, replaces every PLU on the scale with it, and
 * reports the load with the list's checksum; the platform then knows which scales print an
 * out-of-date price. The till applies its promotions on top of the printed amount (docs/07 §2.4),
 * so the scale always carries the regular price.
 */
import { z } from "zod";
import type { ScaleValueKind } from "../barcode";
import {
  activeFilterSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  textSchema,
} from "./common";

export const LABEL_SCALE_VENDORS = [
  "digi",
  "cas",
  "aclas",
  "rongta",
  "mettler_toledo",
  "bizerba",
  "dibal",
  "generic",
] as const;
export type LabelScaleVendor = (typeof LABEL_SCALE_VENDORS)[number];

export const LABEL_SCALE_VENDOR_LABELS: Readonly<Record<LabelScaleVendor, string>> = {
  digi: "DIGI",
  cas: "CAS",
  aclas: "Aclas",
  rongta: "Rongta",
  mettler_toledo: "Mettler Toledo",
  bizerba: "Bizerba",
  dibal: "Dibal",
  generic: "Other (CSV import)",
};

export const LABEL_SCALE_LOAD_STATUSES = ["loaded", "failed"] as const;
export type LabelScaleLoadStatus = (typeof LABEL_SCALE_LOAD_STATUSES)[number];

/**
 * `current`: the scale holds today's list. `out_of_date`: prices or PLUs changed since its last
 * load. `failed`: its last load failed. `blocked`: it may not get PLUs (legal verification
 * missing or expired, or more PLUs than it holds).
 */
export const LABEL_SCALE_STATES = [
  "never_loaded",
  "current",
  "out_of_date",
  "failed",
  "blocked",
  "inactive",
] as const;
export type LabelScaleState = (typeof LABEL_SCALE_STATES)[number];

export const LABEL_SCALE_STATE_LABELS: Readonly<Record<LabelScaleState, string>> = {
  never_loaded: "Never loaded",
  current: "Up to date",
  out_of_date: "Out of date",
  failed: "Last load failed",
  blocked: "Blocked",
  inactive: "Inactive",
};

export const LABEL_SCALE_BLOCKS = ["unverified", "verification_expired", "over_capacity"] as const;
export type LabelScaleBlock = (typeof LABEL_SCALE_BLOCKS)[number];

export const LABEL_SCALE_BLOCK_LABELS: Readonly<Record<LabelScaleBlock, string>> = {
  unverified: "Not linked to a verified weighing scale",
  verification_expired: "Legal verification expired",
  over_capacity: "More PLUs than the scale holds",
};

const MAX_NOTE = 300;
const MAX_NAME = 80;
const MAX_MODEL = 60;
const MAX_ERROR = 300;
const MAX_BRIDGE = 80;
const MAX_CATEGORIES = 50;
const MAX_PORT = 65_535;
export const DEFAULT_SCALE_PLU_CAPACITY = 4000;
export const MAX_SCALE_PLU_CAPACITY = 99_999;
/** What a scale label's name line holds. */
export const MAX_SCALE_LABEL_NAME = 40;
export const MAX_SCALE_LABEL_TEXT = 500;
/** Grams (milli-kg) of tare a scale can take off. */
export const MAX_SCALE_TARE_MILLI = 9999;
const MAX_USE_BY_DAYS = 3650;

/**
 * The scale's short code within the branch: capitals, digits and dashes.
 * Matches "SC-01", "FISH1"; rejects "sc 01", "SCALE-NUMBER-ONE".
 * https://regex101.com/?regex=%5E%5BA-Z0-9-%5D%7B1%2C12%7D%24&testString=SC-01%0AFISH1%0Asc%2001
 */
const SCALE_CODE_PATTERN = /^[A-Z0-9-]{1,12}$/;

const HOST_PATTERN =
  /**
   * A network host: an IPv4 address or a host name (labels of letters, digits and inner dashes).
   * Matches "192.168.1.40", "scale-fish.local"; rejects "http://x", "-bad", "a..b".
   * https://regex101.com/?regex=%5E(%3F%3D.%7B1%2C253%7D%24)%5BA-Za-z0-9%5D(%3F%3A%5BA-Za-z0-9-%5D%7B0%2C61%7D%5BA-Za-z0-9%5D)%3F(%3F%3A%5C.%5BA-Za-z0-9%5D(%3F%3A%5BA-Za-z0-9-%5D%7B0%2C61%7D%5BA-Za-z0-9%5D)%3F)*%24&testString=192.168.1.40%0Ascale-fish.local%0Ahttp%3A%2F%2Fx
   */
  /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

/**
 * A SHA-256 checksum in lower-case hex.
 * Matches 64 hex digits ("9f86d0…0a08"); rejects "XYZ", 63 digits.
 * https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24&testString=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
 */
const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;

export const scaleChecksumSchema = z.string().regex(CHECKSUM_PATTERN, {
  error: "A checksum is 64 lower-case hex digits",
});

const scaleCodeFieldSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(SCALE_CODE_PATTERN, { error: "Use 1 to 12 capitals, digits or dashes" });

const hostSchema = z
  .string()
  .trim()
  .regex(HOST_PATTERN, { error: "Enter an IP address or host name" });

const scaleFields = {
  name: textSchema(MAX_NAME),
  vendor: z.enum(LABEL_SCALE_VENDORS),
  model: textSchema(MAX_MODEL).nullable(),
  host: hostSchema.nullable(),
  port: z.int().min(1).max(MAX_PORT).nullable(),
  /** Only SKUs in these categories (or below them); empty = every SKU with a scale code. */
  categoryIds: z.array(idSchema).max(MAX_CATEGORIES),
  /** How many PLUs the scale holds. */
  pluCapacity: z.int().min(1).max(MAX_SCALE_PLU_CAPACITY),
  /** CMP-03: the legally verified weighing scale this is (D-155). */
  weighingScaleId: idSchema.nullable(),
  note: textSchema(MAX_NOTE).nullable(),
};

export const createLabelScaleBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  code: scaleCodeFieldSchema,
  name: scaleFields.name,
  vendor: scaleFields.vendor,
  model: scaleFields.model.default(null),
  host: scaleFields.host.default(null),
  port: scaleFields.port.default(null),
  categoryIds: scaleFields.categoryIds.default([]),
  pluCapacity: scaleFields.pluCapacity.default(DEFAULT_SCALE_PLU_CAPACITY),
  weighingScaleId: scaleFields.weighingScaleId.default(null),
  note: scaleFields.note.default(null),
});
export type CreateLabelScaleBody = z.output<typeof createLabelScaleBodySchema>;

export const updateLabelScaleBodySchema = z
  .strictObject({
    code: scaleCodeFieldSchema.optional(),
    name: scaleFields.name.optional(),
    vendor: scaleFields.vendor.optional(),
    model: scaleFields.model.optional(),
    host: scaleFields.host.optional(),
    port: scaleFields.port.optional(),
    categoryIds: scaleFields.categoryIds.optional(),
    pluCapacity: scaleFields.pluCapacity.optional(),
    weighingScaleId: scaleFields.weighingScaleId.optional(),
    note: scaleFields.note.optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"),
    "Change at least one field",
  );
export type UpdateLabelScaleBody = z.output<typeof updateLabelScaleBodySchema>;

export const labelScaleListQuerySchema = listQuerySchema({
  sort: ["code", "name", "lastLoadAt"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    vendor: z.enum(LABEL_SCALE_VENDORS).optional(),
    state: z.enum(LABEL_SCALE_STATES).optional(),
    active: activeFilterSchema,
  },
});

export interface LabelScaleLoadSummary {
  readonly status: LabelScaleLoadStatus;
  readonly checksum: string;
  readonly pluCount: number;
  readonly error: string | null;
  readonly at: string;
}

export interface LabelScaleDto {
  readonly id: string;
  readonly branchId: string;
  readonly code: string;
  readonly name: string;
  readonly vendor: LabelScaleVendor;
  readonly model: string | null;
  readonly host: string | null;
  readonly port: number | null;
  readonly categoryIds: readonly string[];
  readonly pluCapacity: number;
  readonly weighingScaleId: string | null;
  /** The linked weighing scale's verification (CMP-03), when linked. */
  readonly verification: {
    readonly serialNo: string;
    readonly verificationNo: string;
    readonly expiresOn: string;
    readonly expired: boolean;
  } | null;
  readonly note: string | null;
  readonly isActive: boolean;
  readonly state: LabelScaleState;
  /** Why the scale may not get PLUs; empty unless `state` is `blocked`. */
  readonly blocks: readonly LabelScaleBlock[];
  /** The list the scale should hold now, as last worked out (feed, check job or this read). */
  readonly current: {
    readonly checksum: string;
    readonly pluCount: number;
    /** When the list last changed. */
    readonly since: string;
  } | null;
  readonly lastLoad: LabelScaleLoadSummary | null;
  /** The last load that succeeded (what the scale prints now). */
  readonly lastGoodLoad: LabelScaleLoadSummary | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const LABEL_SCALE_FEED_FORMATS = ["json", "csv"] as const;
export type LabelScaleFeedFormat = (typeof LABEL_SCALE_FEED_FORMATS)[number];

export const labelScalePluQuerySchema = z.strictObject({
  /** The checksum the scale holds: when it is still current the PLUs are left out. */
  known: scaleChecksumSchema.optional(),
  format: z.enum(LABEL_SCALE_FEED_FORMATS).default("json"),
});

/** One PLU as the scale holds it. Prices are VAT-inclusive, before any promotion. */
export interface LabelScalePluDto {
  /** The PLU number on the scale (the scale code as a number). */
  readonly plu: number;
  /** The five digits its labels carry (CAT-06). */
  readonly scaleCode: string;
  readonly variantId: string;
  readonly sku: string;
  /** The label's name line (at most 40 characters). */
  readonly labelName: string;
  readonly name: string;
  /** `weight`: priced per unit weighed (kg) or measured; `piece`: a fixed price per item. */
  readonly pricing: "weight" | "piece";
  readonly unitCode: string;
  /** The till's regular price for one unit (one kg, litre or piece). */
  readonly unitPricePaisa: number;
  readonly mrpPaisa: number | null;
  /** Grams the scale takes off for the tray; 0 for none. */
  readonly tareMilli: number;
  /** Days from packing to the use-by date printed; null prints none. */
  readonly useByDays: number | null;
  /** Ingredients, storage or other text printed on the label. */
  readonly labelText: string | null;
}

export interface LabelScaleFeedDto {
  readonly scaleId: string;
  readonly branchId: string;
  readonly code: string;
  readonly vendor: LabelScaleVendor;
  /** SHA-256 of the PLU list; report it back after loading. */
  readonly checksum: string;
  readonly generatedAt: string;
  /** True when `known` is the current checksum: `plus` is then empty and nothing needs loading. */
  readonly unchanged: boolean;
  readonly pluCount: number;
  /** How the scale prints its barcodes (the branch's `pos.scaleBarcodePrefix` / `…Value`). */
  readonly barcodeFormat: { readonly prefix: string; readonly valueKind: ScaleValueKind };
  /** The whole list: load it in place of every PLU on the scale. */
  readonly plus: readonly LabelScalePluDto[];
}

export const labelScaleLoadBodySchema = z
  .strictObject({
    /** The bridge's id for this report (UUIDv7): sending it again changes nothing. */
    id: idSchema,
    /** The checksum of the list the bridge tried to load. */
    checksum: scaleChecksumSchema,
    status: z.enum(LABEL_SCALE_LOAD_STATUSES),
    /** PLUs on the scale after the load. */
    pluCount: z.int().min(0).max(MAX_SCALE_PLU_CAPACITY),
    error: textSchema(MAX_ERROR).nullable().default(null),
    /** The bridge program and its version, for support. */
    bridge: textSchema(MAX_BRIDGE).nullable().default(null),
  })
  .refine((body) => body.status !== "failed" || body.error !== null, {
    error: "Say why the load failed",
    path: ["error"],
  });
export type LabelScaleLoadBody = z.output<typeof labelScaleLoadBodySchema>;

export const labelScaleLoadListQuerySchema = listQuerySchema({
  sort: ["reportedAt"],
  defaultSort: "-reportedAt",
  filters: { status: z.enum(LABEL_SCALE_LOAD_STATUSES).optional() },
});

export interface LabelScaleLoadDto {
  readonly id: string;
  readonly scaleId: string;
  readonly checksum: string;
  readonly status: LabelScaleLoadStatus;
  readonly pluCount: number;
  readonly error: string | null;
  readonly bridge: string | null;
  /** The list loaded was the current one when it was reported. */
  readonly wasCurrent: boolean;
  readonly reportedAt: string;
  readonly reportedBy: { readonly id: string; readonly name: string } | null;
}

/** What a scale PLU carries beyond the catalog (D-217); the platform stays its only source. */
export const scalePluAttributesBodySchema = z.strictObject({
  /** Null = the SKU's name, cut to 40 characters. */
  labelName: textSchema(MAX_SCALE_LABEL_NAME).nullable(),
  tareMilli: z.int().min(0).max(MAX_SCALE_TARE_MILLI),
  /** Null = the product's shelf life (CAT-04), if any. */
  useByDays: z.int().min(1).max(MAX_USE_BY_DAYS).nullable(),
  labelText: textSchema(MAX_SCALE_LABEL_TEXT).nullable(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});
export type ScalePluAttributesBody = z.output<typeof scalePluAttributesBodySchema>;

export interface ScalePluAttributesDto {
  readonly variantId: string;
  readonly scaleCode: string | null;
  readonly labelName: string | null;
  readonly tareMilli: number;
  readonly useByDays: number | null;
  readonly labelText: string | null;
  readonly updatedAt: string | null;
}

/** The first `MAX_SCALE_LABEL_NAME` characters of a name, trimmed. */
export function scaleLabelName(name: string): string {
  return name.trim().slice(0, MAX_SCALE_LABEL_NAME).trim();
}

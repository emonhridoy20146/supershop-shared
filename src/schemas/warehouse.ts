/**
 * Warehouse and distribution (WMS-01…11, phase 6): the stored values of the phase-6 warehouse
 * tables, and the request and response schemas each task adds (6.3–6.5).
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import {
  activeFilterSchema,
  booleanQuerySchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import type { BatchRefDto, LocationRefDto } from "./inventory";
import type { BranchRefDto, LineVariantDto, UserRefDto } from "./purchasing";

/** WMS-01: a warehouse (DC) holds stock but has no tills. */
export const BRANCH_TYPES = ["store", "warehouse"] as const;
export type BranchType = (typeof BRANCH_TYPES)[number];
export const BRANCH_TYPE_LABELS: Readonly<Record<BranchType, string>> = {
  store: "Store",
  warehouse: "Warehouse / distribution centre",
};

/** WMS-03 */
export const PUTAWAY_STATUSES = ["open", "done", "cancelled"] as const;
export type PutawayStatus = (typeof PUTAWAY_STATUSES)[number];

/** WMS-04 */
export const REPLENISHMENT_STATUSES = [
  "draft",
  "requested",
  "approved",
  "picking",
  "dispatched",
  "received",
  "rejected",
  "cancelled",
] as const;
export type ReplenishmentStatus = (typeof REPLENISHMENT_STATUSES)[number];
export const REPLENISHMENT_SOURCES = ["auto", "manual"] as const;
export type ReplenishmentSource = (typeof REPLENISHMENT_SOURCES)[number];

/** WMS-05 */
export const PICK_LIST_STATUSES = ["open", "picking", "picked", "packed", "cancelled"] as const;
export type PickListStatus = (typeof PICK_LIST_STATUSES)[number];
export const PICK_LIST_REF_TYPES = ["transfer", "b2b_order", "online_order"] as const;
export type PickListRefType = (typeof PICK_LIST_REF_TYPES)[number];

/** WMS-06/07 */
export const SHIPMENT_STATUSES = [
  "packed",
  "dispatched",
  "received",
  "received_with_discrepancy",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export const VEHICLE_TYPES = [
  "van",
  "truck",
  "pickup",
  "motorcycle",
  "rickshaw_van",
  "other",
] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

/** WMS-09 */
export const QUALITY_RESULTS = ["accept", "reject", "quarantine"] as const;
export type QualityResult = (typeof QUALITY_RESULTS)[number];

/** WMS-10: ABC classes for cycle-count plans. */
export const ABC_CLASSES = ["A", "B", "C"] as const;
export type AbcClass = (typeof ABC_CLASSES)[number];

/** WMS-11 / CAT-15 / POS-24 */
export const SERIAL_STATUSES = ["in_stock", "sold", "returned", "scrapped", "in_transit"] as const;
export type SerialStatus = (typeof SERIAL_STATUSES)[number];

// ---------------------------------------------------------------------------------------------
// Requests and responses of task 6.3: bins, bin stock, put-away, quality checks (WMS-01…03, 09)

/** Bin codes are printed as barcodes: capitals, digits and dashes (`A-01-02-3`). */
export const binCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{0,23}$/, { error: "Use 1–24 capitals, digits or dashes" });

const binPartSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,6}$/, { error: "Use 1–6 capitals or digits" });

const binShape = {
  zone: binPartSchema,
  aisle: binPartSchema.nullable(),
  rack: binPartSchema.nullable(),
  shelf: binPartSchema.nullable(),
  /** Base units × 1000 the bin holds; null = not limited. */
  capacityMilli: positiveMilliQtySchema.nullable(),
  isPickable: z.boolean(),
  sortOrder: z.int().min(0).max(1_000_000),
};

export const createBinBodySchema = z.strictObject({
  id: idSchema,
  locationId: idSchema,
  code: binCodeSchema,
  zone: binShape.zone,
  aisle: binShape.aisle.default(null),
  rack: binShape.rack.default(null),
  shelf: binShape.shelf.default(null),
  capacityMilli: binShape.capacityMilli.default(null),
  isPickable: binShape.isPickable.default(true),
  sortOrder: binShape.sortOrder.default(0),
});
export type CreateBinBody = z.input<typeof createBinBodySchema>;

const rangeSchema = z
  .strictObject({ from: z.int().min(1).max(99), to: z.int().min(1).max(99) })
  .refine((range) => range.from <= range.to, { error: "`from` must not be after `to`" });

/** Most bins one generate call may create. */
export const MAX_GENERATED_BINS = 500;

/**
 * WMS-02: lays out a zone in one go — every aisle × rack × shelf in the ranges becomes a bin
 * coded `ZONE-AA-RR-S` (aisle and rack two digits). Codes that already exist are skipped.
 */
export const generateBinsBodySchema = z
  .strictObject({
    locationId: idSchema,
    zone: binShape.zone,
    aisles: rangeSchema,
    racks: rangeSchema,
    shelves: rangeSchema,
    capacityMilli: binShape.capacityMilli.default(null),
    isPickable: binShape.isPickable.default(true),
  })
  .refine(
    (body) =>
      (body.aisles.to - body.aisles.from + 1) *
        (body.racks.to - body.racks.from + 1) *
        (body.shelves.to - body.shelves.from + 1) <=
      MAX_GENERATED_BINS,
    { error: `At most ${MAX_GENERATED_BINS} bins at a time`, path: ["shelves"] },
  );
export type GenerateBinsBody = z.input<typeof generateBinsBodySchema>;

/** The code `generateBinsBodySchema` gives one bin. */
export function generatedBinCode(zone: string, aisle: number, rack: number, shelf: number) {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${zone}-${two(aisle)}-${two(rack)}-${shelf}`;
}

export const updateBinBodySchema = z
  .strictObject({
    zone: binShape.zone.optional(),
    aisle: binShape.aisle.optional(),
    rack: binShape.rack.optional(),
    shelf: binShape.shelf.optional(),
    capacityMilli: binShape.capacityMilli.optional(),
    isPickable: binShape.isPickable.optional(),
    sortOrder: binShape.sortOrder.optional(),
    /** A bin can be deactivated only when it is empty. */
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateBinBody = z.input<typeof updateBinBodySchema>;

export const binListQuerySchema = listQuerySchema({
  sort: ["code", "zone", "sortOrder", "createdAt"],
  defaultSort: "sortOrder",
  filters: {
    branchId: idSchema.optional(),
    locationId: idSchema.optional(),
    zone: binPartSchema.optional(),
    status: activeFilterSchema,
    /** Only bins holding (true) or not holding (false) any stock. */
    occupied: booleanQuerySchema.optional(),
  },
});
export type BinListQuery = z.input<typeof binListQuerySchema>;

export const binLabelsBodySchema = z.strictObject({
  binIds: z.array(idSchema).min(1).max(MAX_GENERATED_BINS),
});

export const binStockQuerySchema = listQuerySchema({
  sort: ["bin", "variant"],
  defaultSort: "bin",
  filters: {
    branchId: idSchema.optional(),
    locationId: idSchema.optional(),
    binId: idSchema.optional(),
    variantId: idSchema.optional(),
  },
});
export type BinStockQuery = z.input<typeof binStockQuerySchema>;

/** Stock of a location not yet in any bin (WMS-03). */
export const unbinnedStockQuerySchema = listQuerySchema({
  sort: ["variant"],
  defaultSort: "variant",
  filters: { locationId: idSchema, variantId: idSchema.optional() },
});
export type UnbinnedStockQuery = z.input<typeof unbinnedStockQuerySchema>;

/**
 * WMS-02: moves stock between two bins of one location, into a bin from the location's unbinned
 * stock (`fromBinId` null), or out of a bin back to it (`toBinId` null). Branch stock does not
 * change. Idempotent on `id`.
 */
export const binMoveBodySchema = z
  .strictObject({
    id: idSchema,
    variantId: idSchema,
    batchId: idSchema.nullable().default(null),
    qtyMilli: positiveMilliQtySchema,
    fromBinId: idSchema.nullable(),
    toBinId: idSchema.nullable(),
    note: nullableTextSchema(300).default(null),
  })
  .refine((body) => body.fromBinId !== null || body.toBinId !== null, {
    error: "Choose a bin to move from or to",
    path: ["toBinId"],
  })
  .refine((body) => body.fromBinId !== body.toBinId, {
    error: "Choose two different bins",
    path: ["toBinId"],
  });
export type BinMoveBody = z.input<typeof binMoveBodySchema>;

/** WMS-03: put-away zones — where in a branch the products of a category belong. */
export const putawayZoneRulesBodySchema = z
  .strictObject({
    rules: z.array(z.strictObject({ categoryId: idSchema, zone: binPartSchema })).max(500),
  })
  .refine((body) => new Set(body.rules.map((rule) => rule.categoryId)).size === body.rules.length, {
    error: "Each category may have one zone",
    path: ["rules"],
  });
export type PutawayZoneRulesBody = z.input<typeof putawayZoneRulesBodySchema>;

/** WMS-03: a put-away of stock that came without a receipt line (found stock, a return). */
export const createPutawayTaskBodySchema = z.strictObject({
  id: idSchema,
  locationId: idSchema,
  variantId: idSchema,
  batchId: idSchema.nullable().default(null),
  qtyMilli: positiveMilliQtySchema,
});
export type CreatePutawayTaskBody = z.input<typeof createPutawayTaskBodySchema>;

/**
 * Puts the task's goods (or part of them; the rest stays open as a new task) into a bin of the
 * receiving location.
 */
export const completePutawayBodySchema = z.strictObject({
  binId: idSchema,
  qtyMilli: positiveMilliQtySchema.optional(),
});
export type CompletePutawayBody = z.input<typeof completePutawayBodySchema>;

export const cancelPutawayBodySchema = z.strictObject({ reason: textSchema(300) });

export const putawayListQuerySchema = listQuerySchema({
  sort: ["createdAt", "doneAt"],
  defaultSort: "createdAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(PUTAWAY_STATUSES).optional(),
    goodsReceiptId: idSchema.optional(),
    variantId: idSchema.optional(),
  },
});
export type PutawayListQuery = z.input<typeof putawayListQuerySchema>;

/**
 * WMS-09: the result of checking part (or all) of a posted receipt line. `reject` moves the units
 * to the damaged-goods location, `quarantine` to the branch's quarantine location; `accept` only
 * records the check. A reason is required unless accepted.
 */
export const createQualityCheckBodySchema = z
  .strictObject({
    id: idSchema,
    goodsReceiptItemId: idSchema,
    result: z.enum(QUALITY_RESULTS),
    qtyMilli: positiveMilliQtySchema,
    reason: nullableTextSchema(500).default(null),
  })
  .refine((body) => body.result === "accept" || body.reason !== null, {
    error: "Say why the goods are rejected or quarantined",
    path: ["reason"],
  });
export type CreateQualityCheckBody = z.input<typeof createQualityCheckBodySchema>;

export const QUARANTINE_RELEASE_TO = ["stock", "damaged"] as const;
export type QuarantineReleaseTo = (typeof QUARANTINE_RELEASE_TO)[number];

/** WMS-09: ends a quarantine — back to the receiving location, or to damaged goods. */
export const releaseQualityCheckBodySchema = z.strictObject({
  to: z.enum(QUARANTINE_RELEASE_TO),
  note: textSchema(500),
});
export type ReleaseQualityCheckBody = z.input<typeof releaseQualityCheckBodySchema>;

export const qualityCheckListQuerySchema = listQuerySchema({
  sort: ["checkedAt"],
  defaultSort: "-checkedAt",
  filters: {
    branchId: idSchema.optional(),
    result: z.enum(QUALITY_RESULTS).optional(),
    goodsReceiptId: idSchema.optional(),
    /** Quarantines not yet released. */
    openQuarantine: booleanQuerySchema.optional(),
  },
});
export type QualityCheckListQuery = z.input<typeof qualityCheckListQuerySchema>;

export interface BinRefDto {
  readonly id: string;
  readonly code: string;
  readonly zone: string;
}

export interface BinDto extends BinRefDto {
  readonly branch: BranchRefDto;
  readonly location: LocationRefDto;
  readonly aisle: string | null;
  readonly rack: string | null;
  readonly shelf: string | null;
  readonly capacityMilli: number | null;
  /** Units in the bin, all products together. */
  readonly usedMilli: number;
  /** Null when the bin is not limited. */
  readonly freeMilli: number | null;
  readonly productCount: number;
  readonly isPickable: boolean;
  readonly isActive: boolean;
  readonly sortOrder: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BinStockLineDto {
  readonly bin: BinRefDto;
  readonly location: LocationRefDto;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  readonly qtyMilli: number;
}

export interface BinDetailDto extends BinDto {
  readonly stock: readonly BinStockLineDto[];
}

export interface GenerateBinsResultDto {
  readonly created: readonly BinDto[];
  /** Codes that already existed in the branch. */
  readonly skippedCodes: readonly string[];
}

/** What a bin's barcode label shows; the barcode encodes `code` (Code 128). */
export interface BinLabelDto {
  readonly binId: string;
  readonly code: string;
  readonly barcode: string;
  readonly branchCode: string;
  readonly locationCode: string;
  /** "Zone A · Aisle 01 · Rack 02 · Shelf 3" */
  readonly path: string;
}

export interface UnbinnedStockLineDto {
  readonly location: LocationRefDto;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  /** In the location. */
  readonly onHandMilli: number;
  readonly binnedMilli: number;
  readonly unbinnedMilli: number;
}

export interface BinMoveDto {
  readonly id: string;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  readonly qtyMilli: number;
  readonly from: BinRefDto | null;
  readonly to: BinRefDto | null;
  readonly location: LocationRefDto;
}

export interface PutawayZoneRuleDto {
  readonly categoryId: string;
  readonly categoryName: string;
  readonly zone: string;
}

export interface PutawayTaskDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly location: LocationRefDto;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  readonly qtyMilli: number;
  readonly status: PutawayStatus;
  /** The receipt behind the task; null for manual and released-quarantine tasks. */
  readonly goodsReceipt: {
    readonly id: string;
    readonly number: string | null;
    readonly lineNo: number;
  } | null;
  readonly refType: string | null;
  readonly suggestedBin: (BinRefDto & { readonly freeMilli: number | null }) | null;
  /** Why that bin: it already holds the product, it is in the category's zone, or it is empty. */
  readonly suggestionReason: PutawaySuggestionReason | null;
  readonly doneBin: BinRefDto | null;
  readonly doneAt: string | null;
  readonly doneBy: UserRefDto | null;
  readonly createdAt: string;
}

export const PUTAWAY_SUGGESTION_REASONS = ["same_product", "category_zone", "empty_bin"] as const;
export type PutawaySuggestionReason = (typeof PUTAWAY_SUGGESTION_REASONS)[number];

export interface QualityCheckDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly goodsReceipt: { readonly id: string; readonly number: string | null };
  readonly goodsReceiptItemId: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  readonly result: QualityResult;
  readonly qtyMilli: number;
  readonly reason: string | null;
  readonly checkedAt: string;
  readonly checkedBy: UserRefDto;
  /** Quarantine only. */
  readonly releasedAt: string | null;
  readonly releasedBy: UserRefDto | null;
  readonly releaseNote: string | null;
  readonly releasedTo: QuarantineReleaseTo | null;
}

/** WMS-09: how much of each line of a receipt has been checked, and with what result. */
export interface ReceiptQualityLineDto {
  readonly goodsReceiptItemId: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly receivedMilli: number;
  readonly acceptedMilli: number;
  readonly rejectedMilli: number;
  readonly quarantinedMilli: number;
  readonly uncheckedMilli: number;
}

export interface ReceiptQualityDto {
  readonly goodsReceipt: { readonly id: string; readonly number: string | null };
  readonly lines: readonly ReceiptQualityLineDto[];
}

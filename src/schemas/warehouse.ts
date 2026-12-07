/**
 * Warehouse and distribution (WMS-01…11, phase 6): the stored values of the phase-6 warehouse
 * tables, and the request and response schemas each task adds (6.3–6.5).
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { milliQty } from "../money";
import {
  activeFilterSchema,
  bdMobileSchema,
  booleanQuerySchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  serialNoSchema,
  textSchema,
} from "./common";
import type { BatchRefDto, LocationRefDto, TransferStatus } from "./inventory";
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
/** `supplier_returned`: sent back to the supplier on a purchase return (D-159, Q-SER1). */
export const SERIAL_STATUSES = [
  "in_stock",
  "sold",
  "returned",
  "scrapped",
  "in_transit",
  "supplier_returned",
] as const;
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
  /**
   * Of the unbinned units, those already on open put-away tasks; a manual task can take only
   * `unbinnedMilli − openTaskMilli`. Always set by the API.
   */
  readonly openTaskMilli?: number;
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

// ---------------------------------------------------------------------------------------------
// Task 6.4: replenishment, pick lists and waves, vehicles, shipments, branch receiving and
// cross-dock (WMS-04…08). A replenishment becomes a transfer; pick lists, shipments and the gate
// pass carry that transfer from the warehouse to the branch.

const replenishmentLineSchema = z.strictObject({
  variantId: idSchema,
  requestedMilli: positiveMilliQtySchema,
});

const uniqueVariants = (lines: readonly { variantId: string }[]) =>
  new Set(lines.map((line) => line.variantId)).size === lines.length;

/**
 * WMS-04: a branch's request for stock. `fromBranchId` is the warehouse that sends;
 * `toBranchId` the branch that receives (the acting branch when left out).
 */
export const createReplenishmentBodySchema = z.strictObject({
  id: idSchema,
  fromBranchId: idSchema,
  toBranchId: idSchema.optional(),
  note: nullableTextSchema(500).default(null),
  lines: z
    .array(replenishmentLineSchema)
    .min(1)
    .max(500)
    .refine(uniqueVariants, { error: "A product is listed twice" }),
});
export type CreateReplenishmentBody = z.input<typeof createReplenishmentBodySchema>;

/**
 * WMS-04: builds a draft request from the branch's min/max and sales velocity. The warehouse is
 * the branch's `inventory.replenishFromWarehouseId` setting unless named.
 */
export const generateReplenishmentBodySchema = z.strictObject({
  id: idSchema,
  toBranchId: idSchema.optional(),
  fromBranchId: idSchema.optional(),
});
export type GenerateReplenishmentBody = z.input<typeof generateReplenishmentBodySchema>;

/** Drafts only. */
export const updateReplenishmentBodySchema = z
  .strictObject({
    note: nullableTextSchema(500).optional(),
    lines: z
      .array(replenishmentLineSchema)
      .min(1)
      .max(500)
      .refine(uniqueVariants, { error: "A product is listed twice" })
      .optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => body.note !== undefined || body.lines !== undefined, {
    error: "Nothing to change",
  });
export type UpdateReplenishmentBody = z.input<typeof updateReplenishmentBodySchema>;

/**
 * The warehouse approves what it can send. Every line needs a quantity (zero declines it); the
 * approved lines become a transfer from the warehouse.
 */
export const approveReplenishmentBodySchema = z.strictObject({
  lines: z
    .array(z.strictObject({ itemId: idSchema, approvedMilli: nonNegativeMilliQtySchema }))
    .min(1)
    .max(500)
    .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
      error: "A line is listed twice",
    }),
  note: nullableTextSchema(500).default(null),
});
export type ApproveReplenishmentBody = z.input<typeof approveReplenishmentBodySchema>;

export const replenishmentListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    /** `in`: requests the branch receives; `out`: requests its warehouse fills. */
    direction: z.enum(["in", "out", "all"]).default("all"),
    status: z.enum(REPLENISHMENT_STATUSES).optional(),
    source: z.enum(REPLENISHMENT_SOURCES).optional(),
  },
});
export type ReplenishmentListQuery = z.input<typeof replenishmentListQuerySchema>;

export interface ReplenishmentLineDto {
  readonly id: string;
  readonly variant: LineVariantDto;
  readonly requestedMilli: number;
  readonly approvedMilli: number | null;
  /** Why it was suggested, e.g. "Below minimum: 4 on hand, minimum 10". */
  readonly reason: string | null;
  /** On hand at the warehouse less what it has already promised to other branches. */
  readonly warehouseAvailableMilli: number;
  /** On hand at the requesting branch. */
  readonly branchOnHandMilli: number;
}

export interface ReplenishmentDto {
  readonly id: string;
  readonly number: string | null;
  readonly fromBranch: BranchRefDto;
  readonly toBranch: BranchRefDto;
  readonly status: ReplenishmentStatus;
  readonly source: ReplenishmentSource;
  readonly note: string | null;
  readonly transfer: {
    readonly id: string;
    readonly number: string;
    readonly status: TransferStatus;
  } | null;
  readonly lines: readonly ReplenishmentLineDto[];
  readonly requestedAt: string | null;
  readonly requestedBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly approvedBy: UserRefDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * WMS-05: pick lists for requested transfers of the acting warehouse — one list per transfer; two
 * or more make a wave. Lines come from bins (pickable, walking order), first expiry first.
 */
export const createPickListsBodySchema = z.strictObject({
  transferIds: z
    .array(idSchema)
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A transfer is listed twice" }),
  /** Where the goods are picked; the branch's default location when left out. */
  locationId: idSchema.nullable().default(null),
  assignedTo: idSchema.nullable().default(null),
});
export type CreatePickListsBody = z.input<typeof createPickListsBodySchema>;

export const assignPickListBodySchema = z.strictObject({ userId: idSchema.nullable() });

/**
 * Scan-confirm of one line on a handheld: the bin's barcode (when the line names a bin), the
 * product's barcode or SKU, and how many were picked (fewer = short pick).
 */
export const pickLineBodySchema = z.strictObject({
  pickedMilli: nonNegativeMilliQtySchema,
  binCode: binCodeSchema.optional(),
  productCode: z.string().trim().min(1).max(64),
});
export type PickLineBody = z.input<typeof pickLineBodySchema>;

export const pickListListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(PICK_LIST_STATUSES).optional(),
    waveNo: z.coerce.number().int().min(1).optional(),
    assignedTo: idSchema.optional(),
  },
});
export type PickListListQuery = z.input<typeof pickListListQuerySchema>;

export interface PickLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  /** Null: take it from the location's unbinned stock. */
  readonly bin: BinRefDto | null;
  readonly qtyMilli: number;
  readonly pickedMilli: number | null;
  readonly pickedBy: UserRefDto | null;
  readonly pickedAt: string | null;
}

export interface PickListDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly location: LocationRefDto;
  readonly waveNo: number | null;
  readonly refType: PickListRefType;
  readonly refId: string;
  /** The transfer being picked, with where it goes. */
  readonly transfer: {
    readonly id: string;
    readonly number: string;
    readonly toBranch: BranchRefDto;
  } | null;
  readonly status: PickListStatus;
  readonly assignedTo: UserRefDto | null;
  readonly lines: readonly PickLineDto[];
  /** Units to pick, units picked so far. */
  readonly totalMilli: number;
  readonly pickedMilli: number;
  readonly pickedAt: string | null;
  readonly packedAt: string | null;
  readonly createdAt: string;
}

export const vehicleRegNoSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9 -]{2,29}$/, { error: "Use 3–30 capitals, digits, spaces or dashes" });

export const createVehicleBodySchema = z.strictObject({
  id: idSchema,
  regNo: vehicleRegNoSchema,
  type: z.enum(VEHICLE_TYPES),
  capacityKg: z.int().min(1).max(100_000).nullable().default(null),
  /** The branch the vehicle is based at; null = shared. */
  branchId: idSchema.nullable().default(null),
});
export type CreateVehicleBody = z.input<typeof createVehicleBodySchema>;

export const updateVehicleBodySchema = z
  .strictObject({
    type: z.enum(VEHICLE_TYPES).optional(),
    capacityKg: z.int().min(1).max(100_000).nullable().optional(),
    branchId: idSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateVehicleBody = z.input<typeof updateVehicleBodySchema>;

export const vehicleListQuerySchema = listQuerySchema({
  sort: ["regNo", "createdAt"],
  defaultSort: "regNo",
  filters: { branchId: idSchema.optional(), status: activeFilterSchema },
});

export interface VehicleDto {
  readonly id: string;
  readonly regNo: string;
  readonly type: VehicleType;
  readonly capacityKg: number | null;
  readonly branch: BranchRefDto | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const driverShape = {
  vehicleId: idSchema.nullable(),
  /** A staff user driving; or a hired driver by name and phone. */
  driverId: idSchema.nullable(),
  driverName: nullableTextSchema(100),
  driverPhone: bdMobileSchema.nullable(),
};

/** WMS-06: packs a transfer into a shipment (its pick lists, if any, must be packed). */
export const createShipmentBodySchema = z.strictObject({
  id: idSchema,
  transferId: idSchema,
  vehicleId: driverShape.vehicleId.default(null),
  driverId: driverShape.driverId.default(null),
  driverName: driverShape.driverName.default(null),
  driverPhone: driverShape.driverPhone.default(null),
});
export type CreateShipmentBody = z.input<typeof createShipmentBodySchema>;

/**
 * WMS-06: sends the shipment — the transfer is dispatched (Mushak-6.5 challan) and a gate pass
 * numbered. A vehicle and a driver are required by then.
 */
export const dispatchShipmentBodySchema = z.strictObject({
  vehicleId: driverShape.vehicleId.optional(),
  driverId: driverShape.driverId.optional(),
  driverName: driverShape.driverName.optional(),
  driverPhone: driverShape.driverPhone.optional(),
  fromLocationId: idSchema.nullable().default(null),
  /** D-159 (Q-SER1): per transfer line of a serial-tracked product, one serial per piece sent. */
  serials: z
    .array(
      z.strictObject({ itemId: idSchema, serialNos: z.array(serialNoSchema).min(1).max(5000) }),
    )
    .max(500)
    .default([]),
});
export type DispatchShipmentBody = z.input<typeof dispatchShipmentBodySchema>;

/**
 * WMS-07: the branch counts what arrived against the dispatch note. `receivedMilli` includes
 * damaged units, which go to the damaged-goods location. Short, damaged or over-counted lines are
 * recorded as discrepancies.
 */
export const receiveShipmentBodySchema = z
  .strictObject({
    toLocationId: idSchema.nullable().default(null),
    lines: z
      .array(
        z.strictObject({
          itemId: idSchema,
          receivedMilli: nonNegativeMilliQtySchema,
          damagedMilli: nonNegativeMilliQtySchema.default(milliQty(0)),
          note: nullableTextSchema(300).default(null),
          /** D-159 (Q-SER1): serials that arrived, when less arrived than was sent. */
          serialNos: z.array(serialNoSchema).max(5000).default([]),
        }),
      )
      .min(1)
      .max(500)
      .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
        error: "A line is listed twice",
      }),
    note: nullableTextSchema(500).default(null),
  })
  .refine((body) => body.lines.every((line) => line.damagedMilli <= line.receivedMilli), {
    error: "Damaged units are part of what was received",
    path: ["lines"],
  });
export type ReceiveShipmentBody = z.input<typeof receiveShipmentBodySchema>;

/**
 * WMS-08: forwards goods of a posted receipt at the warehouse to branches without put-away —
 * one transfer and one packed shipment per branch.
 */
export const crossDockBodySchema = z.strictObject({
  goodsReceiptId: idSchema,
  allocations: z
    .array(
      z.strictObject({
        toBranchId: idSchema,
        lines: z
          .array(z.strictObject({ variantId: idSchema, qtyMilli: positiveMilliQtySchema }))
          .min(1)
          .max(500)
          .refine(uniqueVariants, { error: "A product is listed twice" }),
      }),
    )
    .min(1)
    .max(50)
    .refine(
      (allocations) =>
        new Set(allocations.map((allocation) => allocation.toBranchId)).size === allocations.length,
      { error: "A branch is listed twice" },
    ),
});
export type CrossDockBody = z.input<typeof crossDockBodySchema>;

export const shipmentListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number", "dispatchedAt"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    direction: z.enum(["in", "out", "all"]).default("all"),
    status: z.enum(SHIPMENT_STATUSES).optional(),
    crossDock: booleanQuerySchema.optional(),
  },
});
export type ShipmentListQuery = z.input<typeof shipmentListQuerySchema>;

export interface ShipmentDriverDto {
  readonly user: UserRefDto | null;
  readonly name: string | null;
  readonly phone: string | null;
}

export interface ShipmentLineDto {
  /** The transfer line. */
  readonly itemId: string;
  readonly variant: LineVariantDto;
  readonly requestedMilli: number;
  readonly dispatchedMilli: number | null;
  readonly receivedMilli: number | null;
}

export interface ShipmentDiscrepancyDto {
  readonly id: string;
  readonly variant: LineVariantDto;
  readonly expectedMilli: number;
  readonly receivedMilli: number;
  readonly damagedMilli: number;
  /** received − expected: negative = short, positive = over. */
  readonly differenceMilli: number;
  readonly note: string | null;
}

export interface ShipmentDto {
  readonly id: string;
  readonly number: string;
  readonly fromBranch: BranchRefDto;
  readonly toBranch: BranchRefDto;
  readonly transfer: {
    readonly id: string;
    readonly number: string;
    readonly status: TransferStatus;
    readonly challanNo: string | null;
  } | null;
  readonly crossDock: boolean;
  /** Cross-dock: the receipt the goods came in on. */
  readonly goodsReceipt: { readonly id: string; readonly number: string | null } | null;
  readonly status: ShipmentStatus;
  readonly vehicle: {
    readonly id: string;
    readonly regNo: string;
    readonly type: VehicleType;
  } | null;
  readonly driver: ShipmentDriverDto | null;
  readonly gatePassNo: string | null;
  readonly lines: readonly ShipmentLineDto[];
  readonly discrepancies: readonly ShipmentDiscrepancyDto[];
  readonly dispatchedAt: string | null;
  readonly dispatchedBy: UserRefDto | null;
  readonly receivedAt: string | null;
  readonly receivedBy: UserRefDto | null;
  readonly createdAt: string;
}

/** WMS-06: what the gate pass prints; the guard checks it against the vehicle leaving. */
export interface GatePassDto {
  readonly gatePassNo: string;
  readonly shipmentNumber: string;
  readonly transferNumber: string | null;
  /** Mushak-6.5 transfer challan. */
  readonly challanNo: string | null;
  readonly fromBranch: BranchRefDto;
  readonly toBranch: BranchRefDto;
  readonly vehicleRegNo: string;
  readonly vehicleType: VehicleType;
  readonly driverName: string;
  readonly driverPhone: string | null;
  readonly lineCount: number;
  readonly totalMilli: number;
  readonly dispatchedAt: string;
  readonly dispatchedBy: UserRefDto;
}

// ---------------------------------------------------------------------------------------------
// Task 6.5: bin cycle-count plans (WMS-10) and serials with warranty (WMS-11, CAT-15, POS-24)

/** WMS-10: a branch's plans, one per ABC class; the list replaces the branch's plans. */
export const countPlansBodySchema = z
  .strictObject({
    plans: z
      .array(
        z.strictObject({
          abcClass: z.enum(ABC_CLASSES),
          frequencyDays: z.int().min(1).max(366),
          isActive: z.boolean().default(true),
        }),
      )
      .max(3),
  })
  .refine((body) => new Set(body.plans.map((plan) => plan.abcClass)).size === body.plans.length, {
    error: "One plan per class",
    path: ["plans"],
  });
export type CountPlansBody = z.input<typeof countPlansBodySchema>;

/** Runs a plan now: one cycle count per location that holds class stock (or the one named). */
export const runCountPlanBodySchema = z.strictObject({
  locationId: idSchema.nullable().default(null),
});

export interface CountPlanDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly abcClass: AbcClass;
  readonly frequencyDays: number;
  readonly isActive: boolean;
  readonly lastRunAt: string | null;
  /** When the plan is next due; now or earlier = due. */
  readonly nextDueAt: string;
  /** Products of the branch in this class today. */
  readonly productCount: number;
}

export interface CountPlanRunDto {
  readonly plan: CountPlanDto;
  /** The cycle counts opened, one per location. */
  readonly stockCounts: readonly {
    readonly id: string;
    readonly number: string;
    readonly location: LocationRefDto;
    readonly lineCount: number;
  }[];
  /** Locations skipped because a count is already open there. */
  readonly skippedLocations: readonly LocationRefDto[];
}

/** WMS-10: a count's lines in bin walking order, for counting bin by bin. */
export interface BinCountSheetLineDto {
  /** Null: stock of the location outside its bins. */
  readonly bin: BinRefDto | null;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  readonly expectedMilli: number;
}

export interface BinCountSheetDto {
  readonly stockCountId: string;
  readonly number: string;
  readonly location: LocationRefDto;
  readonly lines: readonly BinCountSheetLineDto[];
}

/** WMS-11: serials of stock already on hand (opening stock, before tracking began). */
export const registerSerialsBodySchema = z.strictObject({
  variantId: idSchema,
  branchId: idSchema.optional(),
  serialNos: z
    .array(serialNoSchema)
    .min(1)
    .max(5000)
    .refine((list) => new Set(list).size === list.length, { error: "A serial is listed twice" }),
  note: nullableTextSchema(300).default(null),
});
export type RegisterSerialsBody = z.input<typeof registerSerialsBodySchema>;

export const correctSerialBodySchema = z.strictObject({
  serialNo: serialNoSchema,
  reason: textSchema(300),
});

/** Moves an in-stock serial to another branch (it travelled with a transfer). */
export const moveSerialBodySchema = z.strictObject({
  toBranchId: idSchema,
  reason: textSchema(300),
});

export const serialListQuerySchema = listQuerySchema({
  sort: ["serialNo", "createdAt", "soldOn"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    variantId: idSchema.optional(),
    status: z.enum(SERIAL_STATUSES).optional(),
    /** Sold units whose warranty is still running (true) or over (false). */
    inWarranty: booleanQuerySchema.optional(),
  },
});
export type SerialListQuery = z.input<typeof serialListQuerySchema>;

export const SERIAL_EVENTS = [
  "received",
  "registered",
  "sold",
  "returned",
  "restocked",
  "moved",
  "corrected",
  "scrapped",
  "dispatched",
  "supplier_returned",
  // SVC-04 (D-182): warranty service
  "service_in",
  "service_out",
  "replaced",
] as const;
export type SerialEvent = (typeof SERIAL_EVENTS)[number];

export interface SerialEventDto {
  readonly event: SerialEvent;
  readonly branch: BranchRefDto;
  readonly refType: string | null;
  readonly refId: string | null;
  readonly note: string | null;
  readonly at: string;
  readonly by: UserRefDto | null;
}

export interface SerialDto {
  readonly id: string;
  readonly serialNo: string;
  readonly variant: LineVariantDto;
  readonly status: SerialStatus;
  readonly branch: BranchRefDto;
  readonly goodsReceipt: {
    readonly id: string;
    readonly number: string | null;
    readonly supplierName: string;
    readonly receivedOn: string;
  } | null;
  readonly sale: {
    readonly id: string;
    readonly invoiceNo: string;
    readonly soldOn: string;
  } | null;
  readonly warrantyMonths: number | null;
  readonly warrantyUntil: string | null;
  /** Sold, with warranty running today. */
  readonly inWarranty: boolean;
  readonly createdAt: string;
}

export interface SerialDetailDto extends SerialDto {
  readonly history: readonly SerialEventDto[];
}

/** POS-24: what the warranty slip prints for a sale. */
export interface WarrantySlipDto {
  readonly saleId: string;
  readonly invoiceNo: string;
  readonly soldOn: string;
  readonly branch: BranchRefDto;
  readonly customer: { readonly name: string; readonly phone: string | null } | null;
  readonly lines: readonly {
    readonly variant: LineVariantDto;
    readonly serialNo: string;
    readonly warrantyMonths: number | null;
    readonly warrantyUntil: string | null;
  }[];
}

/** A staff member who can take warehouse work: a picker or a driver. */
export interface WarehouseStaffDto {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
  /** Pickers: pick lists open or being picked with them. Drivers: shipments on the road with them. */
  readonly openWork: number;
}

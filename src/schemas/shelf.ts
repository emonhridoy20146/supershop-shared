/**
 * Shelf data (task 7.16 part 3, D-186): planograms (CAT-17) and the electronic shelf label
 * feed (INT-06). A planogram says where a SKU sits in a branch (fixture → bay → shelf →
 * position) and how much the shelf holds; the label feed tells an ESL system what each
 * label must show — the price the till charges, so shelf and till always agree.
 */
import { z } from "zod";
import {
  activeFilterSchema,
  idSchema,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";

// ---------------------------------------------------------------------------- planogram

export const FIXTURE_KINDS = [
  "gondola",
  "wall_shelf",
  "endcap",
  "chiller",
  "freezer",
  "counter",
  "pegboard",
  "pallet",
  "dump_bin",
] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

export const FIXTURE_KIND_LABELS: Readonly<Record<FixtureKind, string>> = {
  gondola: "Gondola",
  wall_shelf: "Wall shelf",
  endcap: "End cap",
  chiller: "Chiller",
  freezer: "Freezer",
  counter: "Counter",
  pegboard: "Pegboard",
  pallet: "Pallet",
  dump_bin: "Dump bin",
};

export const MAX_FIXTURE_BAYS = 50;
export const MAX_FIXTURE_SHELVES = 20;
export const MAX_SHELF_POSITIONS = 60;
export const MAX_FACINGS = 99;
export const MAX_DEPTH = 99;
export const MAX_STACK = 20;
/** Positions one fixture may hold (a full 50 × 20 gondola with a few SKUs per shelf). */
export const MAX_FIXTURE_POSITIONS = 2000;

const MAX_FIXTURE_NAME = 80;
const MAX_AISLE = 20;
const MAX_NOTES = 500;
const MAX_REASON = 300;

/**
 * Upper-case letters, digits and dashes, starting with a letter or digit, 1–16 long.
 * Matches "A-03", "CHILL1"; rejects "-A", "a-03". https://regex101.com/?regex=%5E%5BA-Z0-9%5D%5BA-Z0-9-%5D%7B0%2C15%7D%24&testString=A-03%0ACHILL1%0A-A%0Aa-03
 */
export const FIXTURE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,15}$/;

const fixtureCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(FIXTURE_CODE_PATTERN, { error: "Use 1–16 capital letters, digits or dashes" });

const fixtureShape = {
  code: fixtureCodeSchema,
  name: textSchema(MAX_FIXTURE_NAME),
  kind: z.enum(FIXTURE_KINDS),
  /** Aisle label as signed in the shop ("3", "Dairy"); null for a fixture outside aisles. */
  aisle: textSchema(MAX_AISLE).nullable().default(null),
  bays: z.int().min(1).max(MAX_FIXTURE_BAYS),
  shelvesPerBay: z.int().min(1).max(MAX_FIXTURE_SHELVES),
  /** The stock location this fixture's goods belong to (a sellable location of the branch). */
  locationId: idSchema.nullable().default(null),
  notes: textSchema(MAX_NOTES).nullable().default(null),
};

export const createFixtureBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  ...fixtureShape,
});
export type CreateFixtureBody = z.output<typeof createFixtureBodySchema>;

export const updateFixtureBodySchema = z
  .strictObject({
    code: fixtureShape.code.optional(),
    name: fixtureShape.name.optional(),
    kind: fixtureShape.kind.optional(),
    aisle: textSchema(MAX_AISLE).nullable().optional(),
    bays: fixtureShape.bays.optional(),
    shelvesPerBay: fixtureShape.shelvesPerBay.optional(),
    locationId: idSchema.nullable().optional(),
    notes: textSchema(MAX_NOTES).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Change at least one field" });
export type UpdateFixtureBody = z.output<typeof updateFixtureBodySchema>;

export const fixtureListQuerySchema = listQuerySchema({
  sort: ["code", "name", "aisle", "updatedAt"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    kind: z.enum(FIXTURE_KINDS).optional(),
    status: activeFilterSchema,
  },
});

export const planogramPositionSchema = z.strictObject({
  bay: z.int().min(1).max(MAX_FIXTURE_BAYS),
  /** Counted from the bottom shelf (1). */
  shelf: z.int().min(1).max(MAX_FIXTURE_SHELVES),
  /** Counted from the left (1). */
  position: z.int().min(1).max(MAX_SHELF_POSITIONS),
  variantId: idSchema,
  /** Units side by side facing the shopper. */
  facings: z.int().min(1).max(MAX_FACINGS),
  /** Units one behind the other. */
  depth: z.int().min(1).max(MAX_DEPTH),
  /** Units stacked on top of each other. */
  stack: z.int().min(1).max(MAX_STACK).default(1),
  /**
   * What the slot holds, in the SKU's unit. Null = facings × depth × stack units; required for
   * goods sold by weight or volume, where a "unit" is not a pack.
   */
  capacityMilli: positiveMilliQtySchema.nullable().default(null),
  /** Below this on hand the slot needs filling; null = one full facing row (facings units). */
  minDisplayMilli: nonNegativeMilliQtySchema.nullable().default(null),
});
export type PlanogramPositionInput = z.output<typeof planogramPositionSchema>;

/** Replaces the fixture's whole layout; an empty list clears it. */
export const setPlanogramBodySchema = z
  .strictObject({
    positions: z.array(planogramPositionSchema).max(MAX_FIXTURE_POSITIONS),
    reason: textSchema(MAX_REASON).nullable().default(null),
  })
  .refine(
    (body) =>
      new Set(body.positions.map((p) => `${p.bay}/${p.shelf}/${p.position}`)).size ===
      body.positions.length,
    { error: "Two items share one bay, shelf and position", path: ["positions"] },
  );
export type SetPlanogramBody = z.output<typeof setPlanogramBodySchema>;

export const PLANOGRAM_SLOT_STATUSES = ["ok", "replenish", "out_of_stock", "backstock"] as const;
export type PlanogramSlotStatus = (typeof PLANOGRAM_SLOT_STATUSES)[number];

export const PLANOGRAM_SLOT_STATUS_LABELS: Readonly<Record<PlanogramSlotStatus, string>> = {
  ok: "On shelf",
  replenish: "Fill the shelf",
  out_of_stock: "Out of stock",
  backstock: "More than the shelf holds",
};

export const planogramComplianceQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  fixtureId: idSchema.optional(),
  status: z.enum(PLANOGRAM_SLOT_STATUSES).optional(),
});

export const unplacedQuerySchema = listQuerySchema({
  sort: ["sku", "name", "onHand"],
  defaultSort: "-onHand",
  filters: { branchId: idSchema.optional() },
});

export interface FixtureDto {
  readonly id: string;
  readonly branch: { readonly id: string; readonly name: string };
  readonly code: string;
  readonly name: string;
  readonly kind: FixtureKind;
  readonly aisle: string | null;
  readonly bays: number;
  readonly shelvesPerBay: number;
  readonly location: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly notes: string | null;
  readonly isActive: boolean;
  readonly positionCount: number;
  readonly updatedBy: { readonly id: string; readonly name: string } | null;
  readonly updatedAt: string;
}

export interface PlanogramPositionDto {
  readonly id: string;
  readonly bay: number;
  readonly shelf: number;
  readonly position: number;
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly unitCode: string;
  };
  readonly facings: number;
  readonly depth: number;
  readonly stack: number;
  /** As entered; null = derived. */
  readonly capacityMilli: number | null;
  readonly minDisplayMilli: number | null;
  /** The capacity and minimum the rules use. */
  readonly effectiveCapacityMilli: number;
  readonly effectiveMinDisplayMilli: number;
}

export interface PlanogramDto {
  readonly fixture: FixtureDto;
  readonly positions: readonly PlanogramPositionDto[];
}

/** Where a SKU sits in a branch. */
export interface PlacementDto {
  readonly fixture: { readonly id: string; readonly code: string; readonly name: string };
  readonly aisle: string | null;
  readonly bay: number;
  readonly shelf: number;
  readonly position: number;
  readonly facings: number;
  readonly effectiveCapacityMilli: number;
}

export interface PlanogramSlotDto extends PlanogramPositionDto {
  readonly fixture: { readonly id: string; readonly code: string; readonly name: string };
  readonly aisle: string | null;
  /** On hand at the branch for this SKU (all sellable locations). */
  readonly onHandMilli: number;
  /** The SKU's capacity over every slot it has in the branch. */
  readonly branchCapacityMilli: number;
  readonly status: PlanogramSlotStatus;
}

export interface PlanogramComplianceDto {
  readonly branchId: string;
  readonly counts: Readonly<Record<PlanogramSlotStatus, number>>;
  readonly slots: readonly PlanogramSlotDto[];
}

export interface UnplacedItemDto {
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly unitCode: string;
  };
  readonly onHandMilli: number;
}

/**
 * The status of one slot (D-186). Branch-wide figures, because stock is kept per location and
 * not per shelf: out of stock at zero, fill the shelf below the minimum, backstock when the
 * branch holds more than all its slots for the SKU take.
 */
export function slotStatus(input: {
  readonly onHandMilli: number;
  readonly minDisplayMilli: number;
  readonly branchCapacityMilli: number;
}): PlanogramSlotStatus {
  if (input.onHandMilli <= 0) return "out_of_stock";
  if (input.onHandMilli < input.minDisplayMilli) return "replenish";
  if (input.onHandMilli > input.branchCapacityMilli) return "backstock";
  return "ok";
}

const UNIT_MILLI = 1000;

/** Capacity of a slot: as entered, else facings × depth × stack whole units. */
export function slotCapacityMilli(position: {
  readonly facings: number;
  readonly depth: number;
  readonly stack: number;
  readonly capacityMilli: number | null;
}): number {
  return position.capacityMilli ?? position.facings * position.depth * position.stack * UNIT_MILLI;
}

/** Minimum on show: as entered, else one full row of facings (never above the capacity). */
export function slotMinDisplayMilli(position: {
  readonly facings: number;
  readonly depth: number;
  readonly stack: number;
  readonly capacityMilli: number | null;
  readonly minDisplayMilli: number | null;
}): number {
  return Math.min(
    position.minDisplayMilli ?? position.facings * UNIT_MILLI,
    slotCapacityMilli(position),
  );
}

// ---------------------------------------------------------------------------- shelf labels

export const ESL_CHANGE_KINDS = ["added", "changed", "removed"] as const;
export type EslChangeKind = (typeof ESL_CHANGE_KINDS)[number];

export const ESL_LABEL_STATUSES = ["pending", "shown", "failed"] as const;
export type EslLabelStatus = (typeof ESL_LABEL_STATUSES)[number];

export const ESL_LABEL_STATUS_LABELS: Readonly<Record<EslLabelStatus, string>> = {
  pending: "Waiting for the label",
  shown: "On the label",
  failed: "Label failed",
};

export const MAX_ESL_FEED_PAGE = 1000;
export const DEFAULT_ESL_FEED_PAGE = 500;

/** What one label shows (all prices VAT-inclusive, for one unit, no customer). */
export interface EslLabelContent {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  /** The primary barcode; null when the SKU has none. */
  readonly barcode: string | null;
  readonly unitCode: string;
  /** What the till charges for one unit now, after automatic line promotions. */
  readonly pricePaisa: number;
  /** The price before any promotion (shown struck through when higher). */
  readonly regularPricePaisa: number;
  readonly mrpPaisa: number | null;
  readonly promotion: {
    readonly id: string;
    readonly name: string;
    readonly endsAt: string | null;
  } | null;
  /** First slot in the planogram, for the label's location line; null when unplaced. */
  readonly location: {
    readonly fixtureCode: string;
    readonly aisle: string | null;
    readonly bay: number;
    readonly shelf: number;
    readonly position: number;
  } | null;
  /** The till refuses the SKU (blocked, recalled, outside sale hours…). */
  readonly saleBlocked: boolean;
}

export const eslFeedQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  /** The last `seq` already processed; 0 = from the start. */
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_ESL_FEED_PAGE).default(DEFAULT_ESL_FEED_PAGE),
});

export interface EslChangeDto {
  readonly seq: number;
  readonly kind: EslChangeKind;
  readonly variantId: string;
  /** Null for `removed`. */
  readonly label: EslLabelContent | null;
  readonly createdAt: string;
}

export interface EslFeedDto {
  readonly branchId: string;
  readonly changes: readonly EslChangeDto[];
  /** Pass as `after` for the next page; equal to the request's `after` when nothing is new. */
  readonly nextAfter: number;
  readonly hasMore: boolean;
}

export const eslAckBodySchema = z
  .strictObject({
    branchId: idSchema,
    /** Changes shown on their labels. */
    shown: z.array(z.int().min(1)).max(MAX_ESL_FEED_PAGE).default([]),
    /** Changes the ESL system could not show. */
    failed: z
      .array(z.strictObject({ seq: z.int().min(1), error: textSchema(MAX_REASON) }))
      .max(MAX_ESL_FEED_PAGE)
      .default([]),
  })
  .refine((body) => body.shown.length + body.failed.length > 0, {
    error: "Report at least one change",
  });
export type EslAckBody = z.output<typeof eslAckBodySchema>;

export interface EslAckResultDto {
  readonly shown: number;
  readonly failed: number;
  /** Seqs that are not this branch's, or were already superseded by a newer change. */
  readonly ignored: readonly number[];
}

export const eslLabelListQuerySchema = listQuerySchema({
  sort: ["sku", "name", "changedAt"],
  defaultSort: "-changedAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(ESL_LABEL_STATUSES).optional(),
  },
});

export interface EslLabelDto {
  readonly variantId: string;
  readonly label: EslLabelContent;
  readonly seq: number;
  readonly status: EslLabelStatus;
  readonly changedAt: string;
  readonly shownAt: string | null;
  readonly failure: string | null;
}

export interface EslSummaryDto {
  readonly branchId: string;
  readonly enabled: boolean;
  readonly counts: Readonly<Record<EslLabelStatus, number>>;
  /** Oldest change still waiting for its label. */
  readonly oldestPendingAt: string | null;
  readonly lastRefreshAt: string | null;
}

export const eslRefreshBodySchema = z.strictObject({ branchId: idSchema });

export interface EslRefreshResultDto {
  readonly branchId: string;
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
}

export const ESL_EXPORT_FORMATS = ["json", "csv"] as const;
export const eslExportQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  format: z.enum(ESL_EXPORT_FORMATS).default("json"),
});

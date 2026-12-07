/**
 * Selling-price changes (PRC-01, PRC-02): the base price of a variant or a branch override, now or
 * scheduled, with full history. Prices include VAT and can never exceed the MRP (docs/07 §3).
 */
import { z } from "zod";
import {
  activeFilterSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";

/** `pending_approval` / `rejected`: AUTH-16 maker-checker (D-188). */
export const PRICE_CHANGE_STATUSES = [
  "scheduled",
  "applied",
  "cancelled",
  "failed",
  "pending_approval",
  "rejected",
] as const;
export type PriceChangeStatus = (typeof PRICE_CHANGE_STATUSES)[number];

const priceChangeLineShape = {
  id: idSchema,
  variantId: idSchema,
  /** Null changes the base price; a branch id changes that branch's override. */
  branchId: idSchema.nullable().default(null),
  /** A price group's price (PRC-12) instead of the base price; never with a branch. */
  priceGroupId: idSchema.nullable().default(null),
  /** Null removes a branch override or a group price (the next price applies again). */
  newPricePaisa: nonNegativePaisaSchema.nullable(),
};

interface LineTarget {
  branchId: string | null;
  priceGroupId: string | null;
  newPricePaisa: number | null;
}

function lineIssue(line: LineTarget) {
  return line.branchId === null && line.priceGroupId === null && line.newPricePaisa === null;
}

function bothTargets(line: LineTarget) {
  return line.branchId !== null && line.priceGroupId !== null;
}

const ONE_TARGET = {
  error: "Change a branch price or a price group's price, not both",
  path: ["priceGroupId"],
};

export const createPriceChangeBodySchema = z
  .strictObject({
    ...priceChangeLineShape,
    /** When the price takes effect; omitted or in the past = now. */
    effectiveAt: instantSchema.optional(),
    reason: nullableTextSchema(300).default(null),
  })
  .refine((body) => !lineIssue(body), {
    error: "The base price cannot be removed; give a new price",
    path: ["newPricePaisa"],
  })
  .refine((body) => !bothTargets(body), ONE_TARGET);
export type CreatePriceChangeBody = z.input<typeof createPriceChangeBodySchema>;

/** Many prices in one transaction (bulk edit grid, price lists); each line keeps its own id. */
export const bulkPriceChangeBodySchema = z
  .strictObject({
    changes: z.array(z.strictObject(priceChangeLineShape)).min(1).max(500),
    effectiveAt: instantSchema.optional(),
    reason: nullableTextSchema(300).default(null),
  })
  .superRefine((body, ctx) => {
    const keys = new Set<string>();
    body.changes.forEach((line, index) => {
      if (lineIssue(line)) {
        ctx.addIssue({
          code: "custom",
          message: "The base price cannot be removed; give a new price",
          path: ["changes", index, "newPricePaisa"],
        });
      }
      if (bothTargets(line)) {
        ctx.addIssue({
          code: "custom",
          message: ONE_TARGET.error,
          path: ["changes", index, "priceGroupId"],
        });
      }
      const key = `${line.variantId}:${line.branchId ?? (line.priceGroupId ? `group:${line.priceGroupId}` : "base")}`;
      if (keys.has(key)) {
        ctx.addIssue({
          code: "custom",
          message: "This price is changed twice in the same request",
          path: ["changes", index, "variantId"],
        });
      }
      keys.add(key);
    });
  });
export type BulkPriceChangeBody = z.input<typeof bulkPriceChangeBodySchema>;

export const priceChangeListQuerySchema = listQuerySchema({
  sort: ["effectiveAt", "createdAt"],
  defaultSort: "-effectiveAt",
  filters: {
    variantId: idSchema.optional(),
    productId: idSchema.optional(),
    /** A branch id, or `base` for base-price changes only. */
    branchId: z.union([idSchema, z.literal("base")]).optional(),
    priceGroupId: idSchema.optional(),
    status: z.enum(PRICE_CHANGE_STATUSES).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);
export type PriceChangeListQuery = z.input<typeof priceChangeListQuerySchema>;

export interface PriceChangeDto {
  readonly id: string;
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly productId: string;
    readonly productName: string;
  };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly priceGroup: PriceGroupRefDto | null;
  /** The price before the change (null when a branch or group had no price of its own). */
  readonly oldPricePaisa: number | null;
  readonly newPricePaisa: number | null;
  readonly effectiveAt: string;
  readonly status: PriceChangeStatus;
  readonly appliedAt: string | null;
  readonly reason: string | null;
  readonly failureReason: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly cancelledBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  /** AUTH-16 (D-188): who approved or rejected the change, when the maker-checker applies. */
  readonly approvedBy?: { readonly id: string; readonly name: string } | null;
  readonly approvedAt?: string | null;
  readonly rejectedBy?: { readonly id: string; readonly name: string } | null;
  readonly rejectReason?: string | null;
}

const MAX_REJECT_REASON = 300;
export const rejectPriceChangeBodySchema = z.strictObject({
  reason: textSchema(MAX_REJECT_REASON),
});

// ---------------------------------------------------------------------------------------------
// Price groups (PRC-12): zone prices over regions

/** A price group's code: 2–8 capital letters or digits, like region and branch codes. */
export const priceGroupCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,8}$/, { error: "Use 2 to 8 letters or digits" });

export const createPriceGroupBodySchema = z.strictObject({
  id: idSchema,
  code: priceGroupCodeSchema,
  name: textSchema(80),
});

export const updatePriceGroupBodySchema = z.strictObject({
  name: textSchema(80),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

/** The regions whose branches take the group's prices (each region in at most one group). */
export const priceGroupRegionsBodySchema = z.strictObject({
  regionIds: z
    .array(idSchema)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A region is listed twice" }),
});

export const priceGroupListQuerySchema = listQuerySchema({
  sort: ["code", "name"],
  defaultSort: "code",
  filters: { status: activeFilterSchema },
});

export const priceGroupPricesQuerySchema = listQuerySchema({
  sort: ["sku"],
  defaultSort: "sku",
  filters: {},
});

export interface PriceGroupRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface PriceGroupDto extends PriceGroupRefDto {
  readonly isActive: boolean;
  readonly regions: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }[];
  /** Branches in the group's regions and their sub-regions. */
  readonly branchCount: number;
  readonly priceCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PriceGroupPriceDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly productName: string;
  readonly pricePaisa: number;
  readonly basePricePaisa: number;
  readonly updatedAt: string;
}

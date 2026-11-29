/**
 * Selling-price changes (PRC-01, PRC-02): the base price of a variant or a branch override, now or
 * scheduled, with full history. Prices include VAT and can never exceed the MRP (docs/07 §3).
 */
import { z } from "zod";
import {
  dateRangeQueryShape,
  idSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
} from "./common";

export const PRICE_CHANGE_STATUSES = ["scheduled", "applied", "cancelled", "failed"] as const;
export type PriceChangeStatus = (typeof PRICE_CHANGE_STATUSES)[number];

const priceChangeLineShape = {
  id: idSchema,
  variantId: idSchema,
  /** Null changes the base price; a branch id changes that branch's override. */
  branchId: idSchema.nullable().default(null),
  /** Null removes a branch override (the base price applies again). */
  newPricePaisa: nonNegativePaisaSchema.nullable(),
};

function lineIssue(line: { branchId: string | null; newPricePaisa: number | null }) {
  return line.branchId === null && line.newPricePaisa === null;
}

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
  });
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
      const key = `${line.variantId}:${line.branchId ?? "base"}`;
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
  /** The price before the change (null when a branch had no override). */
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
}

/**
 * Advanced finance (FIN-01…20, phase 6): the stored values of the phase-6 finance tables.
 * Request and response schemas come with tasks 6.10–6.14. Stored values: add, never rename.
 */
import { z } from "zod";
import { divRoundHalfUp, paisa, type Paisa } from "../money";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positivePaisaSchema,
} from "./common";
import type { BranchRefDto, LineVariantDto, SupplierRefDto, UserRefDto } from "./purchasing";

/** FIN-01 */
export const LANDED_COST_TYPES = ["freight", "labour", "customs", "insurance", "other"] as const;
export type LandedCostType = (typeof LANDED_COST_TYPES)[number];
export const LANDED_COST_BASES = ["value", "qty", "weight"] as const;
export type LandedCostBasis = (typeof LANDED_COST_BASES)[number];

/** FIN-02 / FIN-14 */
export const DEPRECIATION_METHODS = ["straight_line", "reducing_balance"] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];
export const DEPRECIATION_BOOKS = ["accounting", "tax"] as const;
export type DepreciationBook = (typeof DEPRECIATION_BOOKS)[number];
export const FIXED_ASSET_STATUSES = ["active", "disposed", "written_off"] as const;
export type FixedAssetStatus = (typeof FIXED_ASSET_STATUSES)[number];

/** FIN-03 */
export const BANK_LINE_STATUSES = ["unmatched", "matched", "ignored"] as const;
export type BankLineStatus = (typeof BANK_LINE_STATUSES)[number];

/** FIN-08 / FIN-18 */
export const WITHHOLDING_TYPES = ["vds", "tds"] as const;
export type WithholdingType = (typeof WITHHOLDING_TYPES)[number];

/** FIN-09 / FIN-13 */
export const LOAN_TYPES = ["bank_loan", "owner_loan", "lease"] as const;
export type LoanType = (typeof LOAN_TYPES)[number];

/** FIN-10 */
export const FISCAL_YEAR_STATUSES = ["open", "closing", "closed"] as const;
export type FiscalYearStatus = (typeof FISCAL_YEAR_STATUSES)[number];

/** FIN-11 */
export const PETTY_CASH_ENTRY_TYPES = ["top_up", "spend", "return"] as const;
export type PettyCashEntryType = (typeof PETTY_CASH_ENTRY_TYPES)[number];

// ---------------------------------------------------------------------------------------------
// Task 6.10: landed cost (FIN-01)

const landedCostWeightsSchema = z
  .array(
    z.strictObject({
      goodsReceiptItemId: idSchema,
      /** Grams × 1000. */
      weightMilli: z.int().min(1).max(1_000_000_000_000),
    }),
  )
  .max(500)
  .refine((rows) => new Set(rows.map((row) => row.goodsReceiptItemId)).size === rows.length, {
    error: "Each receipt line once",
  });

const landedCostShape = {
  goodsReceiptId: idSchema,
  type: z.enum(LANDED_COST_TYPES),
  basis: z.enum(LANDED_COST_BASES),
  amountPaisa: positivePaisaSchema,
  /** Weight basis: the lines' weights (kept for the receipt; lines already weighed may be left out). */
  weights: landedCostWeightsSchema.default([]),
};

/** What the allocation would be, without posting. */
export const previewLandedCostBodySchema = z.strictObject(landedCostShape);

export const createLandedCostBodySchema = z.strictObject({
  id: idSchema,
  ...landedCostShape,
  /** The party that bills it (a transporter, a clearing agent), set up as a supplier. */
  supplierId: idSchema,
  reference: nullableTextSchema(80).default(null),
  /** The bill's date; default today. */
  businessDate: businessDateSchema.optional(),
});
export type CreateLandedCostBody = z.input<typeof createLandedCostBodySchema>;

export const landedCostListQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "-businessDate",
  filters: {
    goodsReceiptId: idSchema.optional(),
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/**
 * FIN-01: how much of a receipt line's share of a landed cost goes into stock. The units still on
 * hand (at most the units received) carry their part into the average cost; the rest was already
 * sold, transferred or written off and goes to cost of goods sold. Rounded half up.
 */
export function capitalisedShare(
  allocatedPaisa: number,
  receivedMilli: number,
  onHandMilli: number,
): { capitalisedPaisa: Paisa; expensedPaisa: Paisa } {
  if (receivedMilli <= 0 || onHandMilli <= 0) {
    return { capitalisedPaisa: paisa(0), expensedPaisa: paisa(allocatedPaisa) };
  }
  const held = Math.min(onHandMilli, receivedMilli);
  const capitalised = paisa(
    Number(divRoundHalfUp(BigInt(allocatedPaisa) * BigInt(held), BigInt(receivedMilli))),
  );
  return { capitalisedPaisa: capitalised, expensedPaisa: paisa(allocatedPaisa - capitalised) };
}

export interface LandedCostLineDto {
  readonly goodsReceiptItemId: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  /** Units received, free units included. */
  readonly qtyMilli: number;
  /** The line's value at receipt (after bill discount and charges). */
  readonly valuePaisa: number;
  readonly weightMilli: number | null;
  readonly amountPaisa: number;
  readonly capitalisedPaisa: number;
  readonly expensedPaisa: number;
}

export interface LandedCostPreviewDto {
  readonly goodsReceipt: { readonly id: string; readonly number: string | null };
  readonly basis: LandedCostBasis;
  readonly amountPaisa: number;
  readonly lines: readonly LandedCostLineDto[];
  readonly capitalisedPaisa: number;
  readonly expensedPaisa: number;
}

export interface LandedCostDto extends LandedCostPreviewDto {
  readonly id: string;
  readonly type: LandedCostType;
  readonly branch: BranchRefDto;
  readonly supplier: SupplierRefDto;
  readonly reference: string | null;
  readonly businessDate: string;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
}

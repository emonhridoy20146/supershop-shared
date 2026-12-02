/**
 * Advanced finance (FIN-01…20, phase 6): the stored values of the phase-6 finance tables.
 * Request and response schemas come with tasks 6.10–6.14. Stored values: add, never rename.
 */
import { z } from "zod";
import { addMonths } from "../dates";
import { allocate, divRoundHalfUp, paisa, type Paisa } from "../money";
import {
  businessDateSchema,
  ifUnmodifiedSinceSchema,
  idSchema,
  nonNegativePaisaSchema,
  textSchema,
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

// ---------------------------------------------------------------------------------------------
// Task 6.11: fixed assets and depreciation (FIN-02, FIN-14), loans (FIN-09)

/** `YYYY-MM` */
export const yearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: "Use a month in the form YYYY-MM" });

/** Months from `from` to `to` (both `YYYY-MM`), counting both: 2026-01 → 2026-03 is 3. */
export function monthsInclusive(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm) + 1;
}

export interface DepreciationBasis {
  /** What the book depreciates (the tax book: cost up to its cap). */
  readonly basisPaisa: number;
  readonly salvagePaisa: number;
  readonly method: DepreciationMethod;
  /** Straight line over a life; null with a yearly rate instead (tax rates). */
  readonly lifeMonths: number | null;
  /** Yearly rate in basis points (reducing balance, or straight line by rate). */
  readonly rateBp: number | null;
  /** The month depreciation starts: the month of acquisition (`YYYY-MM`). */
  readonly startMonth: string;
}

/**
 * FIN-02/14: depreciation from the start month through `period`, both included, never taking
 * the book below salvage. Straight line spreads `basis − salvage` evenly over the life (or at the
 * yearly rate); reducing balance takes rate ÷ 12 of the book value each month. Half-up rounding;
 * a finished straight-line life lands exactly on salvage.
 */
export function depreciationThrough(asset: DepreciationBasis, period: string): Paisa {
  const months = monthsInclusive(asset.startMonth, period);
  const depreciable = asset.basisPaisa - asset.salvagePaisa;
  if (months <= 0 || depreciable <= 0) return paisa(0);
  if (asset.method === "straight_line") {
    if (asset.lifeMonths !== null) {
      if (months >= asset.lifeMonths) return paisa(depreciable);
      return paisa(
        Number(divRoundHalfUp(BigInt(depreciable) * BigInt(months), BigInt(asset.lifeMonths))),
      );
    }
    const rate = asset.rateBp ?? 0;
    const taken = Number(
      divRoundHalfUp(BigInt(asset.basisPaisa) * BigInt(rate) * BigInt(months), 120_000n),
    );
    return paisa(Math.min(taken, depreciable));
  }
  const rate = BigInt(asset.rateBp ?? 0);
  let bookValue = BigInt(asset.basisPaisa);
  const floor = BigInt(asset.salvagePaisa);
  for (let month = 0; month < Math.min(months, 1200); month += 1) {
    const charge = divRoundHalfUp(bookValue * rate, 120_000n);
    if (charge <= 0n) break;
    bookValue = bookValue - charge < floor ? floor : bookValue - charge;
    if (bookValue === floor) break;
  }
  return paisa(Number(BigInt(asset.basisPaisa) - bookValue));
}

export interface LoanInstalment {
  readonly installmentNo: number;
  readonly dueOn: string;
  readonly principalPaisa: Paisa;
  readonly interestPaisa: Paisa;
}

/**
 * FIN-09: monthly instalments of equal principal (split exactly), each with a month's interest
 * on the balance still owed (yearly rate ÷ 12, half up). The first falls a month after the start.
 */
export function loanSchedule(input: {
  readonly principalPaisa: number;
  readonly rateBp: number;
  readonly termMonths: number;
  readonly startOn: string;
}): LoanInstalment[] {
  const principals = allocate(
    paisa(input.principalPaisa),
    Array.from({ length: input.termMonths }, () => 1),
  );
  let balance = BigInt(input.principalPaisa);
  return principals.map((principalPaisa, index) => {
    const interestPaisa = paisa(Number(divRoundHalfUp(balance * BigInt(input.rateBp), 120_000n)));
    balance -= BigInt(principalPaisa);
    return {
      installmentNo: index + 1,
      dueOn: addMonths(input.startOn, index + 1),
      principalPaisa,
      interestPaisa,
    };
  });
}

const codeSchema = z
  .string()
  .trim()
  .min(1)
  .max(30)
  .regex(/^[A-Za-z0-9][A-Za-z0-9-/]*$/, { error: "Letters, digits, - and / only" });

/** How an asset was paid for. */
export const assetFundingSchema = z.discriminatedUnion("source", [
  /** Bought on credit: owed to the supplier. */
  z.strictObject({ source: z.literal("supplier"), supplierId: idSchema }),
  /** Paid from the branch's safe, bank or wallet. */
  z.strictObject({ source: z.literal("cash"), cashAccountId: idSchema }),
  /** Brought in by the owner (or an asset the business already had at go-live). */
  z.strictObject({ source: z.literal("capital") }),
]);

export const createFixedAssetBodySchema = z
  .strictObject({
    id: idSchema,
    code: codeSchema,
    name: textSchema(160),
    category: textSchema(60),
    branchId: idSchema,
    acquiredOn: businessDateSchema,
    costPaisa: positivePaisaSchema,
    salvagePaisa: nonNegativePaisaSchema.default(paisa(0)),
    method: z.enum(DEPRECIATION_METHODS),
    lifeMonths: z.int().min(1).max(1200),
    rateBp: z.int().min(1).max(10_000).nullable().default(null),
    /** FIN-14: the tax book (Income Tax Act rate); null keeps no tax book. */
    taxMethod: z.enum(DEPRECIATION_METHODS).nullable().default(null),
    taxRateBp: z.int().min(1).max(10_000).nullable().default(null),
    /** FIN-14: the most the tax book may depreciate (e.g. the vehicle cost cap). */
    taxCostCapPaisa: positivePaisaSchema.nullable().default(null),
    /** An asset account of the chart; default "Fixed assets" (1700). */
    assetAccountId: idSchema.nullable().default(null),
    serialNo: nullableTextSchema(80).default(null),
    note: nullableTextSchema(500).default(null),
    funding: assetFundingSchema,
  })
  .refine((body) => body.salvagePaisa < body.costPaisa, {
    error: "Salvage must be less than the cost",
    path: ["salvagePaisa"],
  })
  .refine((body) => (body.method === "reducing_balance") === (body.rateBp !== null), {
    error: "Reducing balance needs a yearly rate (and straight line none)",
    path: ["rateBp"],
  })
  .refine((body) => (body.taxMethod === null) === (body.taxRateBp === null), {
    error: "A tax book needs both its method and its yearly rate",
    path: ["taxRateBp"],
  });
export type CreateFixedAssetBody = z.input<typeof createFixedAssetBodySchema>;

export const updateFixedAssetBodySchema = z
  .strictObject({
    name: textSchema(160).optional(),
    category: textSchema(60).optional(),
    serialNo: nullableTextSchema(80).optional(),
    note: nullableTextSchema(500).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const disposeFixedAssetBodySchema = z
  .strictObject({
    status: z.enum(["disposed", "written_off"]),
    disposedOn: businessDateSchema,
    proceedsPaisa: nonNegativePaisaSchema.default(paisa(0)),
    /** Where the sale money went (safe, bank or wallet); needed when there are proceeds. */
    cashAccountId: idSchema.nullable().default(null),
    reason: textSchema(500),
  })
  .refine((body) => body.proceedsPaisa === 0 || body.cashAccountId !== null, {
    error: "Choose where the money went",
    path: ["cashAccountId"],
  })
  .refine((body) => body.status === "disposed" || body.proceedsPaisa === 0, {
    error: "A write-off brings in nothing",
    path: ["proceedsPaisa"],
  });

export const fixedAssetListQuerySchema = listQuerySchema({
  sort: ["code", "acquiredOn", "name"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(FIXED_ASSET_STATUSES).optional(),
    category: z.string().trim().max(60).optional(),
  },
});

export interface FixedAssetBookDto {
  readonly accumulatedPaisa: number;
  readonly bookValuePaisa: number;
  /** The last period depreciated in this book, or null. */
  readonly lastPeriod: string | null;
}

export interface FixedAssetDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly category: string;
  readonly branch: BranchRefDto;
  readonly acquiredOn: string;
  readonly costPaisa: number;
  readonly salvagePaisa: number;
  readonly method: DepreciationMethod;
  readonly lifeMonths: number;
  readonly rateBp: number | null;
  readonly taxMethod: DepreciationMethod | null;
  readonly taxRateBp: number | null;
  readonly taxCostCapPaisa: number | null;
  readonly assetAccount: { readonly id: string; readonly code: string; readonly name: string };
  readonly status: FixedAssetStatus;
  readonly disposedOn: string | null;
  readonly disposalProceedsPaisa: number | null;
  readonly serialNo: string | null;
  readonly note: string | null;
  readonly accounting: FixedAssetBookDto;
  readonly tax: FixedAssetBookDto | null;
  readonly updatedAt: string;
}

export const createDepreciationRunBodySchema = z.strictObject({
  id: idSchema,
  book: z.enum(DEPRECIATION_BOOKS),
  period: yearMonthSchema,
});

export const depreciationRunListQuerySchema = listQuerySchema({
  sort: ["period"],
  defaultSort: "-period",
  filters: { book: z.enum(DEPRECIATION_BOOKS).optional() },
});

export interface DepreciationRunDto {
  readonly id: string;
  readonly book: DepreciationBook;
  readonly period: string;
  readonly totalPaisa: number;
  readonly lines: readonly {
    readonly asset: { readonly id: string; readonly code: string; readonly name: string };
    readonly branch: BranchRefDto;
    readonly amountPaisa: number;
    readonly bookValuePaisa: number;
  }[];
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
}

export const createLoanBodySchema = z.strictObject({
  id: idSchema,
  code: codeSchema,
  type: z.enum(LOAN_TYPES),
  lender: textSchema(160),
  /** The branch whose books carry it; null for the business as a whole. */
  branchId: idSchema.nullable().default(null),
  principalPaisa: positivePaisaSchema,
  /** Yearly interest in basis points (0 for an interest-free owner loan). */
  rateBp: z.int().min(0).max(10_000),
  startOn: businessDateSchema,
  termMonths: z.int().min(1).max(600),
  /** Where the money came in (safe, bank or wallet of the branch). */
  cashAccountId: idSchema,
  /** A liability account of the chart; default "Loans payable" (2400). */
  liabilityAccountId: idSchema.nullable().default(null),
  note: nullableTextSchema(500).default(null),
});
export type CreateLoanBody = z.input<typeof createLoanBodySchema>;

export const repayLoanBodySchema = z.strictObject({
  installmentNo: z.int().min(1).max(600),
  /** Default today. */
  paidOn: businessDateSchema.optional(),
  cashAccountId: idSchema,
});

export const loanListQuerySchema = listQuerySchema({
  sort: ["code", "startOn"],
  defaultSort: "code",
  filters: {
    type: z.enum(LOAN_TYPES).optional(),
    status: z.enum(["active", "closed", "all"]).default("active"),
  },
});

export interface LoanInstalmentDto {
  readonly installmentNo: number;
  readonly dueOn: string;
  readonly principalPaisa: number;
  readonly interestPaisa: number;
  readonly paidAt: string | null;
  readonly journalEntryId: string | null;
}

export interface LoanDto {
  readonly id: string;
  readonly code: string;
  readonly type: LoanType;
  readonly lender: string;
  readonly branch: BranchRefDto | null;
  readonly principalPaisa: number;
  readonly rateBp: number;
  readonly startOn: string;
  readonly termMonths: number;
  readonly liabilityAccount: { readonly id: string; readonly code: string; readonly name: string };
  readonly isActive: boolean;
  readonly note: string | null;
  readonly outstandingPaisa: number;
  readonly nextDue: LoanInstalmentDto | null;
  readonly schedule: readonly LoanInstalmentDto[];
  readonly createdAt: string;
}

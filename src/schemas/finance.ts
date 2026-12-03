/**
 * Advanced finance (FIN-01…20, phase 6): the stored values of the phase-6 finance tables.
 * Request and response schemas come with tasks 6.10–6.14. Stored values: add, never rename.
 */
import { z } from "zod";
import { addMonths } from "../dates";
import { allocate, divRoundHalfUp, paisa, parseTaka, subtractPaisa, type Paisa } from "../money";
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

/** D-159 (Q-FIN1): how a loan is repaid — equal monthly instalments (EMI) or equal principal. */
export const LOAN_REPAYMENT_METHODS = ["emi", "equal_principal"] as const;
export type LoanRepaymentMethod = (typeof LOAN_REPAYMENT_METHODS)[number];

/**
 * The equal monthly instalment (EMI) of a loan: `P × r × (1 + r)ⁿ ÷ ((1 + r)ⁿ − 1)` with
 * `r` = yearly rate ÷ 12, computed exactly in BigInt and rounded half up. Without interest it is
 * the principal ÷ months (half up).
 */
export function loanEmi(input: {
  readonly principalPaisa: number;
  readonly rateBp: number;
  readonly termMonths: number;
}): Paisa {
  if (input.termMonths < 1) throw new RangeError("the term must be at least one month");
  const principal = BigInt(input.principalPaisa);
  const months = BigInt(input.termMonths);
  if (input.rateBp === 0) return paisa(Number(divRoundHalfUp(principal, months)));
  const base = 120_000n;
  const grown = base + BigInt(input.rateBp);
  const grownPower = grown ** months;
  const basePower = base ** months;
  return paisa(
    Number(
      divRoundHalfUp(
        principal * BigInt(input.rateBp) * grownPower,
        base * (grownPower - basePower),
      ),
    ),
  );
}

/**
 * FIN-09: monthly instalments, the first a month after the start, each with a month's interest on
 * the balance still owed (yearly rate ÷ 12, half up).
 * - `equal_principal`: the principal split exactly into equal parts.
 * - `emi` (D-159, Q-FIN1): the same payment every month (`loanEmi`); the principal part is what is
 *   left after interest, and the last instalment clears what remains.
 */
export function loanSchedule(input: {
  readonly principalPaisa: number;
  readonly rateBp: number;
  readonly termMonths: number;
  readonly startOn: string;
  readonly method?: LoanRepaymentMethod;
}): LoanInstalment[] {
  const method = input.method ?? "equal_principal";
  let balance = BigInt(input.principalPaisa);
  const interestOn = (owed: bigint) =>
    paisa(Number(divRoundHalfUp(owed * BigInt(input.rateBp), 120_000n)));
  if (method === "emi") {
    const payment = BigInt(loanEmi(input));
    return Array.from({ length: input.termMonths }, (_, index) => {
      const interestPaisa = interestOn(balance);
      const last = index === input.termMonths - 1;
      let principal = last ? balance : payment - BigInt(interestPaisa);
      if (principal > balance) principal = balance;
      if (principal < 0n) principal = 0n;
      balance -= principal;
      return {
        installmentNo: index + 1,
        dueOn: addMonths(input.startOn, index + 1),
        principalPaisa: paisa(Number(principal)),
        interestPaisa,
      };
    });
  }
  const principals = allocate(
    paisa(input.principalPaisa),
    Array.from({ length: input.termMonths }, () => 1),
  );
  return principals.map((principalPaisa, index) => {
    const interestPaisa = interestOn(balance);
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
  /** D-159 (Q-FIN1): equal monthly instalments (default) or equal principal. */
  repaymentMethod: z.enum(LOAN_REPAYMENT_METHODS).default("emi"),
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
  /** D-159 (Q-FIN1). Always set by the API. */
  readonly repaymentMethod?: LoanRepaymentMethod;
  /** The EMI (equal-instalment loans). Always set by the API. */
  readonly emiPaisa?: number | null;
  readonly liabilityAccount: { readonly id: string; readonly code: string; readonly name: string };
  readonly isActive: boolean;
  readonly note: string | null;
  readonly outstandingPaisa: number;
  readonly nextDue: LoanInstalmentDto | null;
  readonly schedule: readonly LoanInstalmentDto[];
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------------------------
// Task 6.12: bank statement import and reconciliation (FIN-03)

/** Rows a statement file may hold. */
export const MAX_BANK_STATEMENT_ROWS = 5000;

/**
 * A statement date as banks print them: `2026-11-05`, `05/11/2026`, `05-11-2026`, `05.11.2026`
 * (day first, as in Bangladesh) or `05-Nov-2026` / `5 Nov 2026`. Returns `YYYY-MM-DD` or null.
 */
export function parseStatementDate(text: string): string | null {
  const value = text.trim();
  const months = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  let year: number;
  let month: number;
  let day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value))) {
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{4})$/.exec(value))) {
    const index = months.indexOf((match[2] ?? "").toLowerCase());
    if (index < 0) return null;
    [day, month, year] = [Number(match[1]), index + 1, Number(match[3])];
  } else {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * A statement amount: `1,25,000.50`, `-500`, `(500.00)` for a negative, an optional `Cr`/`Dr`
 * suffix (Dr negative), blank for none. Throws on anything else.
 */
export function parseStatementAmount(text: string): Paisa | null {
  let value = text.trim().replace(/\s+/g, " ");
  if (value === "" || value === "-") return null;
  let negative = false;
  const suffix = /\s*(cr|dr)\.?$/i.exec(value);
  if (suffix) {
    negative = (suffix[1] ?? "").toLowerCase() === "dr";
    value = value.slice(0, suffix.index).trim();
  }
  const bracketed = /^\((.*)\)$/.exec(value);
  if (bracketed) {
    negative = true;
    value = bracketed[1] ?? "";
  }
  const amount = parseTaka(value.replace(/^(?:BDT|Tk\.?)\s*/i, ""));
  return paisa(negative ? -Math.abs(amount) : amount);
}

/** Days between two business dates (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export interface BankMatchCandidate {
  readonly journalLineId: string;
  readonly businessDate: string;
  readonly amountPaisa: number;
  readonly text: string;
}

/**
 * FIN-03 matching rule: the same signed amount within `windowDays`; a candidate whose memo
 * carries the line's reference (cheque or transaction number) comes first, then the nearest
 * date, then the earliest. Returns the ranked candidates.
 */
export function rankBankCandidates<T extends BankMatchCandidate>(
  line: {
    readonly valueDate: string;
    readonly amountPaisa: number;
    readonly reference: string | null;
  },
  candidates: readonly T[],
  windowDays: number,
): T[] {
  const reference = line.reference?.trim().toLowerCase() ?? "";
  const scored = candidates
    .filter(
      (candidate) =>
        candidate.amountPaisa === line.amountPaisa &&
        Math.abs(daysBetween(line.valueDate, candidate.businessDate)) <= windowDays,
    )
    .map((candidate) => ({
      candidate,
      hasReference:
        reference.length >= 3 && candidate.text.toLowerCase().includes(reference) ? 0 : 1,
      gap: Math.abs(daysBetween(line.valueDate, candidate.businessDate)),
    }));
  scored.sort(
    (a, b) =>
      a.hasReference - b.hasReference ||
      a.gap - b.gap ||
      a.candidate.businessDate.localeCompare(b.candidate.businessDate) ||
      a.candidate.journalLineId.localeCompare(b.candidate.journalLineId),
  );
  return scored.map((entry) => entry.candidate);
}

const multipartPaisa = z
  .string()
  .trim()
  .regex(/^-?\d{1,15}$/, { error: "Whole paisa" })
  .transform((value) => paisa(Number(value)));

/** multipart/form-data fields that come with the statement file. */
export const importBankStatementBodySchema = z.strictObject({
  cashAccountId: idSchema,
  /** Needed when the file has no balance column. */
  openingPaisa: multipartPaisa.optional(),
  closingPaisa: multipartPaisa.optional(),
});

export const autoMatchBankStatementBodySchema = z.strictObject({
  windowDays: z.int().min(0).max(31).default(7),
});

export const bankLineParamsSchema = z.strictObject({ id: idSchema, lineId: idSchema });

export const matchBankLineBodySchema = z.strictObject({ journalLineId: idSchema });

export const ignoreBankLineBodySchema = z.strictObject({ reason: textSchema(300) });

/** Books a line the books do not have yet (bank charges, interest) and matches it. */
export const postBankLineBodySchema = z.strictObject({
  /** The other side: an income or expense account of the chart. */
  accountId: idSchema,
  memo: textSchema(200),
});

export const bankStatementListQuerySchema = listQuerySchema({
  sort: ["periodTo"],
  defaultSort: "-periodTo",
  filters: {
    cashAccountId: idSchema.optional(),
    reconciled: z.enum(["yes", "no", "all"]).default("all"),
  },
});

export const bankCandidatesQuerySchema = z.strictObject({
  windowDays: z.coerce.number().int().min(0).max(366).default(31),
  /** Any amount (for a manual match across a split); default the line's own amount. */
  anyAmount: z.enum(["true", "false"]).default("false"),
});

export interface BankJournalLineDto {
  readonly journalLineId: string;
  readonly journalEntryId: string;
  readonly businessDate: string;
  readonly sourceType: string | null;
  readonly memo: string | null;
  /** Into the bank is positive. */
  readonly amountPaisa: number;
}

export interface BankStatementLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly valueDate: string;
  readonly description: string;
  readonly reference: string | null;
  readonly amountPaisa: number;
  readonly balancePaisa: number | null;
  readonly status: BankLineStatus;
  readonly match: BankJournalLineDto | null;
  readonly matchedAt: string | null;
}

export interface BankStatementDto {
  readonly id: string;
  readonly cashAccount: {
    readonly id: string;
    readonly name: string;
    readonly branchId: string | null;
  };
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly openingPaisa: number;
  readonly closingPaisa: number;
  readonly counts: {
    readonly unmatched: number;
    readonly matched: number;
    readonly ignored: number;
  };
  readonly importedAt: string;
  readonly importedBy: UserRefDto;
  readonly reconciledAt: string | null;
  readonly reconciledBy: UserRefDto | null;
  /** On the single-statement view only. */
  readonly lines?: readonly BankStatementLineDto[];
}

/** FIN-03: the reconciliation at the statement's end. */
export interface BankReconciliationDto {
  readonly statementId: string;
  readonly periodTo: string;
  readonly statementClosingPaisa: number;
  /** The bank account's balance in the books at the statement's last day. */
  readonly bookBalancePaisa: number;
  /** Book entries up to the last day not on any statement yet (cheques not presented …). */
  readonly outstanding: readonly BankJournalLineDto[];
  readonly outstandingPaisa: number;
  /** Statement lines neither matched nor ignored. */
  readonly unmatchedLines: readonly BankStatementLineDto[];
  readonly unmatchedPaisa: number;
  /**
   * Books against bank where the account's statements start: the book balance before the first
   * statement (its opening entry included) less that statement's opening. Always set by the API.
   */
  readonly startDifferencePaisa?: number;
  /**
   * book − outstanding + unmatched statement lines − statement closing − the start difference:
   * 0 when it all agrees.
   */
  readonly differencePaisa: number;
}

// ---------------------------------------------------------------------------------------------
// Task 6.13: budgets (FIN-04), cost centres (FIN-05), petty cash (FIN-11)

export const costCentreCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{2,12}$/, { error: "2–12 capital letters, digits or -" });

export const createCostCentreBodySchema = z.strictObject({
  id: idSchema,
  code: costCentreCodeSchema,
  name: textSchema(80),
  /** A branch's department; null for one that spans branches. */
  branchId: idSchema.nullable().default(null),
});

export const updateCostCentreBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => body.name !== undefined || body.isActive !== undefined, {
    error: "Nothing to change",
  });

export const costCentreListQuerySchema = z.strictObject({
  status: z.enum(["active", "inactive", "all"]).default("active"),
  branchId: idSchema.optional(),
});

export interface CostCentreDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly branch: BranchRefDto | null;
  readonly isActive: boolean;
}

export const fiscalYearParamSchema = z.coerce.number().int().min(2000).max(2200);

/** Sets a fiscal year's budget: every row given replaces its amount; 0 removes it. */
export const setBudgetsBodySchema = z.strictObject({
  fiscalYear: z.int().min(2000).max(2200),
  rows: z
    .array(
      z.strictObject({
        accountId: idSchema,
        branchId: idSchema.nullable().default(null),
        costCentreId: idSchema.nullable().default(null),
        /** Calendar month 1–12 within the fiscal year. */
        month: z.int().min(1).max(12),
        amountPaisa: nonNegativePaisaSchema,
      }),
    )
    .min(1)
    .max(5000)
    .refine(
      (rows) =>
        new Set(
          rows.map((row) => `${row.accountId}|${row.branchId}|${row.costCentreId}|${row.month}`),
        ).size === rows.length,
      { error: "Each account, branch, cost centre and month once" },
    ),
});

export const budgetQuerySchema = z.strictObject({
  fiscalYear: fiscalYearParamSchema,
  branchId: idSchema.optional(),
  costCentreId: idSchema.optional(),
});

export interface BudgetRowDto {
  readonly account: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly type: string;
  };
  readonly branch: BranchRefDto | null;
  readonly costCentre: { readonly id: string; readonly code: string; readonly name: string } | null;
  /** Twelve amounts in fiscal-year order (first month of the fiscal year first). */
  readonly months: readonly number[];
  readonly totalPaisa: number;
}

export interface BudgetDto {
  readonly fiscalYear: number;
  readonly label: string;
  /** `YYYY-MM` of each of the twelve months, in order. */
  readonly months: readonly string[];
  readonly rows: readonly BudgetRowDto[];
}

/** Budget against actual for the fiscal year to date (or through a month). */
export const budgetVsActualQuerySchema = z.strictObject({
  fiscalYear: fiscalYearParamSchema,
  branchId: idSchema.optional(),
  costCentreId: idSchema.optional(),
  /** Last month counted (`YYYY-MM`); default the current month or the year's end. */
  through: yearMonthSchema.optional(),
});

export interface BudgetVsActualRowDto {
  readonly account: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly type: string;
  };
  readonly budgetPaisa: number;
  /** Income: credit − debit; expense: debit − credit. */
  readonly actualPaisa: number;
  /** Favourable positive: income above budget, expense below. */
  readonly variancePaisa: number;
  /** Actual as basis points of budget; null without a budget. */
  readonly usedBp: number | null;
}

export interface BudgetVsActualDto {
  readonly fiscalYear: number;
  readonly from: string;
  readonly to: string;
  readonly rows: readonly BudgetVsActualRowDto[];
  readonly totals: {
    readonly incomeBudgetPaisa: number;
    readonly incomeActualPaisa: number;
    readonly expenseBudgetPaisa: number;
    readonly expenseActualPaisa: number;
  };
}

/**
 * FIN-04 variance: favourable is positive — income above budget, expense below it. `usedBp` is
 * actual ÷ budget in basis points (half up), null without a budget.
 */
export function budgetVariance(
  type: "income" | "expense",
  budgetPaisa: number,
  actualPaisa: number,
): { variancePaisa: number; usedBp: number | null } {
  const variancePaisa =
    type === "income"
      ? subtractPaisa(paisa(actualPaisa), paisa(budgetPaisa))
      : subtractPaisa(paisa(budgetPaisa), paisa(actualPaisa));
  const usedBp =
    budgetPaisa === 0
      ? null
      : Number(divRoundHalfUp(BigInt(actualPaisa) * 10_000n, BigInt(budgetPaisa)));
  return { variancePaisa, usedBp };
}

export const createPettyCashFloatBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  name: textSchema(80).default("Petty cash"),
  /** The fixed amount the float is topped back up to. */
  imprestPaisa: positivePaisaSchema,
  custodianId: idSchema.nullable().default(null),
  /** Where the first imprest comes from (the branch's safe or bank). */
  sourceCashAccountId: idSchema,
});

export const updatePettyCashFloatBodySchema = z
  .strictObject({
    imprestPaisa: positivePaisaSchema.optional(),
    custodianId: idSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const pettyCashEntryBodySchema = z.discriminatedUnion("type", [
  /** Money paid out of the float, charged to an expense account. */
  z.strictObject({
    id: idSchema,
    type: z.literal("spend"),
    amountPaisa: positivePaisaSchema,
    accountId: idSchema,
    description: textSchema(200),
    receiptFileId: idSchema.nullable().default(null),
    costCentreId: idSchema.nullable().default(null),
    businessDate: businessDateSchema.optional(),
  }),
  /** Refills the float from the safe or bank; default: back up to the imprest. */
  z.strictObject({
    id: idSchema,
    type: z.literal("top_up"),
    sourceCashAccountId: idSchema,
    amountPaisa: positivePaisaSchema.optional(),
    businessDate: businessDateSchema.optional(),
  }),
  /** Money handed back into the float (an unused advance), against the account it came from. */
  z.strictObject({
    id: idSchema,
    type: z.literal("return"),
    amountPaisa: positivePaisaSchema,
    accountId: idSchema,
    description: textSchema(200),
    businessDate: businessDateSchema.optional(),
  }),
]);

export const pettyCashEntryListQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "-businessDate",
  filters: {
    type: z.enum(PETTY_CASH_ENTRY_TYPES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PettyCashFloatDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly cashAccount: { readonly id: string; readonly name: string };
  readonly imprestPaisa: number;
  readonly balancePaisa: number;
  /** What a top-up now would put back: imprest − balance (0 when at or above). */
  readonly topUpDuePaisa: number;
  readonly custodian: UserRefDto | null;
  readonly isActive: boolean;
}

export interface PettyCashEntryDto {
  readonly id: string;
  readonly type: PettyCashEntryType;
  readonly businessDate: string;
  /** Signed: top-ups and returns in, spends out. */
  readonly amountPaisa: number;
  readonly account: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly description: string;
  readonly receiptFileId: string | null;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
}

// ---------------------------------------------------------------------------------------------
// Task 6.14: withholding (FIN-08), year-end (FIN-10), auditor and accounting export (FIN-12,
// INT-08)

export const withholdingAppliesToSchema = z.discriminatedUnion("scope", [
  /** Every supplier payment. */
  z.strictObject({ scope: z.literal("all_suppliers") }),
  /** Payments to these suppliers (a transporter, a landlord, a contractor …). */
  z.strictObject({
    scope: z.literal("suppliers"),
    supplierIds: z.array(idSchema).min(1).max(500),
    /** What the payments are for, shown on the certificate (e.g. "Transport service"). */
    service: textSchema(80).optional(),
  }),
]);
export type WithholdingAppliesTo = z.output<typeof withholdingAppliesToSchema>;

export const createWithholdingRuleBodySchema = z
  .strictObject({
    id: idSchema,
    type: z.enum(WITHHOLDING_TYPES),
    name: textSchema(120),
    rateBp: z.int().min(0).max(10_000),
    /** FIN-18: when the supplier has no BIN (VDS) or TIN (TDS), or is paid outside a bank. */
    higherRateBp: z.int().min(0).max(10_000).nullable().default(null),
    appliesTo: withholdingAppliesToSchema,
    /** Payments below this are not withheld. */
    thresholdPaisa: nonNegativePaisaSchema.default(paisa(0)),
    /** A liability account; default VDS payable (2210) or TDS payable (2220). */
    payableAccountId: idSchema.nullable().default(null),
    validFrom: businessDateSchema,
    validTo: businessDateSchema.nullable().default(null),
  })
  .refine((body) => body.higherRateBp === null || body.higherRateBp >= body.rateBp, {
    error: "The higher rate cannot be below the rate",
    path: ["higherRateBp"],
  })
  .refine((body) => body.validTo === null || body.validTo >= body.validFrom, {
    error: "Ends before it starts",
    path: ["validTo"],
  });

export const updateWithholdingRuleBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    validTo: businessDateSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const withholdingRuleListQuerySchema = z.strictObject({
  type: z.enum(WITHHOLDING_TYPES).optional(),
  status: z.enum(["active", "inactive", "all"]).default("active"),
  supplierId: idSchema.optional(),
});

export interface WithholdingRuleDto {
  readonly id: string;
  readonly type: WithholdingType;
  readonly name: string;
  readonly rateBp: number;
  readonly higherRateBp: number | null;
  readonly appliesTo: WithholdingAppliesTo;
  readonly thresholdPaisa: number;
  readonly payableAccount: { readonly id: string; readonly code: string; readonly name: string };
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly isActive: boolean;
}

/**
 * FIN-08/18: the rate a payment is withheld at — the higher rate when the supplier lacks the
 * identity the type needs (BIN for VDS, TIN for TDS) or is paid in cash, else the rate.
 */
export function withholdingRateBp(
  rule: {
    readonly type: WithholdingType;
    readonly rateBp: number;
    readonly higherRateBp: number | null;
  },
  payment: {
    readonly supplierHasBin: boolean;
    readonly supplierHasTin: boolean;
    readonly viaBank: boolean;
    /** FIN-18: the supplier's PSR covers the payment date (TDS only; assumed when not given). */
    readonly supplierHasPsr?: boolean;
  },
): number {
  const lacksId =
    rule.type === "vds"
      ? !payment.supplierHasBin
      : !payment.supplierHasTin || payment.supplierHasPsr === false;
  return rule.higherRateBp !== null && (lacksId || !payment.viaBank)
    ? rule.higherRateBp
    : rule.rateBp;
}

/** FIN-18: withheld money is deposited by the 15th of the month after the deduction. */
export function withholdingDepositDue(businessDate: string): string {
  return `${addMonths(`${businessDate.slice(0, 7)}-01`, 1).slice(0, 7)}-15`;
}

export const withholdingListQuerySchema = listQuerySchema({
  sort: ["businessDate", "depositDueOn"],
  defaultSort: "-businessDate",
  filters: {
    type: z.enum(WITHHOLDING_TYPES).optional(),
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    status: z.enum(["due", "deposited", "all"]).default("all"),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const depositWithholdingsBodySchema = z.strictObject({
  withholdingIds: z.array(idSchema).min(1).max(500),
  /** The treasury challan (or A-challan) number. */
  challanNo: textSchema(60),
  depositedOn: businessDateSchema.optional(),
  /** The bank account the deposit was paid from. */
  cashAccountId: idSchema,
});

export interface WithholdingDto {
  readonly id: string;
  readonly type: WithholdingType;
  readonly rule: { readonly id: string; readonly name: string };
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly supplierPayment: { readonly id: string; readonly number: string } | null;
  readonly businessDate: string;
  readonly basePaisa: number;
  readonly rateBp: number;
  readonly amountPaisa: number;
  readonly certificateNo: string | null;
  readonly depositDueOn: string;
  readonly depositedOn: string | null;
  readonly challanNo: string | null;
  /** Not deposited and past its due day. */
  readonly overdue: boolean;
  readonly voided: boolean;
}

export const FISCAL_YEAR_STEPS = ["start_closing", "close"] as const;

export interface FiscalYearDto {
  readonly startYear: number;
  readonly label: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly status: FiscalYearStatus;
  /** Net profit of the year (income − expenses), all branches. */
  readonly profitPaisa: number;
  readonly closingEntryId: string | null;
  readonly closedAt: string | null;
  readonly closedBy: UserRefDto | null;
}

export const fiscalYearStepBodySchema = z.strictObject({
  reason: textSchema(300).optional(),
});

/** FIN-12 / INT-08: a period of the books to export. */
export const bookExportQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
  })
  .refine((query) => query.from <= query.to, { error: "Ends before it starts", path: ["to"] });

export const ACCOUNTING_EXPORT_FORMATS = ["tally_xml", "xlsx"] as const;
export const accountingExportQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
    format: z.enum(ACCOUNTING_EXPORT_FORMATS).default("xlsx"),
  })
  .refine((query) => query.from <= query.to, { error: "Ends before it starts", path: ["to"] });

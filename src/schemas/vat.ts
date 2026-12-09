import { z } from "zod";
import { divRoundHalfUp, paisa, type Paisa } from "../money";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";
import { binSchema } from "./org";
import type { BranchRefDto, UserRefDto } from "./purchasing";

/**
 * VAT registers, the monthly summary and credit/debit notes (VAT-03, VAT-04, VAT-05; phase 4).
 * Figures come from the documents (sales, returns, goods receipts, purchase returns), never
 * from a client.
 */

/**
 * The VAT share of a returned purchase line: the receipt line's VAT in proportion to the value
 * returned (half up), never more than the receipt line's VAT.
 */
export function returnedLineVat(input: {
  readonly returnedTotalPaisa: Paisa;
  readonly receiptLineTotalPaisa: Paisa;
  readonly receiptLineVatPaisa: Paisa;
}): Paisa {
  if (input.receiptLineTotalPaisa <= 0 || input.receiptLineVatPaisa <= 0) return paisa(0);
  const share = divRoundHalfUp(
    BigInt(input.receiptLineVatPaisa) * BigInt(input.returnedTotalPaisa),
    BigInt(input.receiptLineTotalPaisa),
  );
  return paisa(Math.min(Number(share), input.receiptLineVatPaisa));
}

/** `YYYY-MM`, a calendar month (the VAT return period). */
export const vatMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: "Use a month as YYYY-MM" });

export function monthRange(month: string): { from: string; to: string } {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(days).padStart(2, "0")}` };
}

const registerFilters = {
  branchId: idSchema.optional(),
  from: businessDateSchema,
  to: businessDateSchema,
};

// ---------------------------------------------------------------------------------------------
// VAT-03: sales register (Mushak 6.2 style)

export const salesRegisterQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "businessDate",
  filters: registerFilters,
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/** One rate of one document: an invoice (positive) or a return against it (negative). */
/** The document a sales-register row comes from, so screens link to the right page. */
export const SALES_REGISTER_DOCUMENT_TYPES = [
  "sale",
  "sale_return",
  "transfer",
  "ad_bill",
] as const;
export type SalesRegisterDocumentType = (typeof SALES_REGISTER_DOCUMENT_TYPES)[number];

export interface SalesRegisterRowDto {
  readonly kind: "sale" | "return";
  /** `ad_bill` rows of kind `return` are cancelled ad bills (D-225). */
  readonly documentType: SalesRegisterDocumentType;
  readonly documentId: string;
  readonly documentNumber: string;
  readonly originalInvoiceNo: string | null;
  readonly businessDate: string;
  readonly branch: BranchRefDto;
  readonly buyerName: string | null;
  readonly buyerBin: string | null;
  readonly vatRateBp: number;
  readonly exempt: boolean;
  /** Value without VAT; negative for returns. */
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
}

export interface VatRegisterTotalsDto {
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
}

// ---------------------------------------------------------------------------------------------
// VAT-03: purchase register (Mushak 6.1 style)

export const purchaseRegisterQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "businessDate",
  filters: registerFilters,
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PurchaseRegisterRowDto {
  readonly kind: "receipt" | "return";
  readonly documentId: string;
  readonly documentNumber: string | null;
  readonly businessDate: string;
  readonly branch: BranchRefDto;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly supplierBin: string | null;
  readonly supplierInvoiceNo: string | null;
  readonly mushakNo: string | null;
  readonly mushakDate: string | null;
  /** Whether the input VAT is claimed (BIN valid, a VAT invoice, recoverable). */
  readonly vatClaimable: boolean;
  /** Value without VAT; negative for returns. */
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
}

// ---------------------------------------------------------------------------------------------
// VAT-04: monthly summary

export const vatSummaryQuerySchema = z.strictObject({
  month: vatMonthSchema,
  branchId: idSchema.optional(),
});

export interface VatRateLineDto {
  readonly vatRateBp: number;
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
}

export interface VatSummaryDto {
  readonly month: string;
  readonly from: string;
  readonly to: string;
  readonly branchId: string | null;
  readonly vatRegistered: boolean;
  readonly output: {
    /** Sales by rate, before returns. */
    readonly sales: readonly VatRateLineDto[];
    /** Returns (credit notes) by rate, as positive amounts to subtract. */
    readonly returns: readonly VatRateLineDto[];
    readonly exemptSalesPaisa: number;
    readonly zeroRatedSalesPaisa: number;
    readonly netOutputVatPaisa: number;
  };
  readonly input: {
    readonly claimableTaxablePaisa: number;
    readonly claimableVatPaisa: number;
    /** VAT on purchases that cannot be claimed (no BIN, no VAT invoice, not recoverable). */
    readonly notClaimableVatPaisa: number;
    /** Purchase returns (debit notes) on claimed bills: input VAT given back. */
    readonly returnsVatPaisa: number;
    readonly netInputVatPaisa: number;
  };
  /**
   * VAT-16: adjustments dated in the month — increasing (input credit taken back) adds to what
   * is payable, decreasing (late claims) takes from it. Always set by the API.
   */
  readonly adjustments?: {
    readonly increasingPaisa: number;
    readonly decreasingPaisa: number;
  };
  /** Output − input + increasing − decreasing; positive is payable, negative carried forward. */
  readonly netPayablePaisa: number;
  readonly notes: { readonly creditNotes: number; readonly debitNotes: number };
}

// ---------------------------------------------------------------------------------------------
// VAT-05: credit and debit notes

export const VAT_NOTE_KINDS = ["credit", "debit"] as const;
export type VatNoteKind = (typeof VAT_NOTE_KINDS)[number];

/** `supplier_claim`: a price-difference claim on a VAT-invoiced purchase (Mushak-6.8, D-159). */
export const VAT_NOTE_SOURCES = ["sale_return", "purchase_return", "supplier_claim"] as const;
export type VatNoteSource = (typeof VAT_NOTE_SOURCES)[number];

/** Credit notes are for sale returns (6.7 style); debit notes for purchase returns (6.8 style). */
export const VAT_NOTE_KIND_OF: Readonly<Record<VatNoteSource, VatNoteKind>> = {
  sale_return: "credit",
  purchase_return: "debit",
  supplier_claim: "debit",
};

export const createVatNoteBodySchema = z.strictObject({
  id: idSchema,
  sourceType: z.enum(VAT_NOTE_SOURCES),
  sourceId: idSchema,
  /** Shown on the note; defaults to the return's reason. */
  reason: textSchema(300).optional(),
  /**
   * VAT-14: the recipient, when the return does not carry it. Required (with the address and
   * BIN) when the note's VAT is above the statutory threshold.
   */
  partyName: textSchema(150).optional(),
  partyAddress: textSchema(300).optional(),
  partyBin: binSchema.optional(),
});

export const vatNoteListQuerySchema = listQuerySchema({
  sort: ["businessDate", "createdAt"],
  defaultSort: "-createdAt",
  filters: {
    kind: z.enum(VAT_NOTE_KINDS).optional(),
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const vatNoteCandidatesQuerySchema = z
  .strictObject({
    sourceType: z.enum(VAT_NOTE_SOURCES),
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface VatNoteLineDto {
  readonly vatRateBp: number;
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
}

export interface VatNoteDto {
  readonly id: string;
  readonly number: string;
  readonly kind: VatNoteKind;
  readonly sourceType: VatNoteSource;
  readonly sourceId: string;
  readonly sourceNumber: string | null;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly partyName: string | null;
  readonly partyBin: string | null;
  /** VAT-14. Always set by the API. */
  readonly partyAddress?: string | null;
  readonly originalDocumentNo: string | null;
  readonly originalDocumentDate: string | null;
  readonly reason: string;
  readonly lines: readonly VatNoteLineDto[];
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

/** A return that has no note yet. */
export interface VatNoteCandidateDto {
  readonly sourceType: VatNoteSource;
  readonly sourceId: string;
  readonly sourceNumber: string | null;
  readonly businessDate: string;
  readonly branch: BranchRefDto;
  readonly partyName: string | null;
  readonly totalPaisa: number;
  readonly vatPaisa: number;
}

/** VAT-03: the whole register for a period as a file (`vat.export`). */
export const vatRegisterExportQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    from: businessDateSchema,
    to: businessDateSchema,
    format: z.enum(["csv", "xlsx"]).default("csv"),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// ---------------------------------------------------------------------------------------------
// VAT-15/16: the input-credit tracker and VAT adjustments

/** The month (`YYYY-MM`) `months` after the month of `date`. */
export function monthAfter(date: string, months: number): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7)) - 1 + months;
  const shifted = new Date(Date.UTC(year, month, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * The last day input VAT on an invoice dated `invoiceDate` may be claimed: the end of the tax
 * period `claimMonths` after the invoice month (statutory `vat.inputClaimMonths`).
 */
export function inputClaimDeadline(invoiceDate: string, claimMonths: number): string {
  return monthRange(monthAfter(invoiceDate, claimMonths)).to;
}

export const VAT_ADJUSTMENT_KINDS = ["increasing", "decreasing"] as const;
export type VatAdjustmentKind = (typeof VAT_ADJUSTMENT_KINDS)[number];

/** Stored values: add new ones, never rename one. */
export const VAT_ADJUSTMENT_REASONS = ["bank_payment_missing", "late_claim"] as const;
export type VatAdjustmentReason = (typeof VAT_ADJUSTMENT_REASONS)[number];

export const VAT_ADJUSTMENT_REASON_LABELS: Readonly<Record<VatAdjustmentReason, string>> = {
  bank_payment_missing: "Not paid through a bank in time",
  late_claim: "Input VAT claimed after the purchase",
};

export const INPUT_CREDIT_STATUSES = [
  "claimed",
  "at_risk",
  "taken_back",
  "claimable_late",
  "late_claimed",
  "expired",
  "blocked",
  "not_recoverable",
] as const;
export type InputCreditStatus = (typeof INPUT_CREDIT_STATUSES)[number];

export const INPUT_CREDIT_STATUS_LABELS: Readonly<Record<InputCreditStatus, string>> = {
  claimed: "Claimed",
  at_risk: "Claimed — bank payment due",
  taken_back: "Taken back",
  claimable_late: "Can still be claimed",
  late_claimed: "Claimed late",
  expired: "Claim deadline passed",
  blocked: "Blocked",
  not_recoverable: "Not recoverable",
};

/** Why a purchase's input VAT is blocked or at risk. Stored values. */
export const INPUT_CREDIT_PROBLEMS = [
  "no_mushak",
  "bin_missing",
  "bin_mismatch",
  "not_recoverable",
  "bank_payment_due",
  "bank_payment_missing",
] as const;
export type InputCreditProblem = (typeof INPUT_CREDIT_PROBLEMS)[number];

export const inputCreditQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "-businessDate",
  filters: {
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    status: z.enum(INPUT_CREDIT_STATUSES).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const lateInputClaimBodySchema = z.strictObject({
  id: idSchema,
  /** The supplier's Mushak-6.3, received after the purchase was posted. */
  mushakNo: textSchema(50),
  mushakDate: businessDateSchema,
  reason: textSchema(300),
});

export const vatAdjustmentListQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "-businessDate",
  filters: {
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    kind: z.enum(VAT_ADJUSTMENT_KINDS).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface VatAdjustmentDto {
  readonly id: string;
  readonly number: string;
  readonly kind: VatAdjustmentKind;
  readonly reason: VatAdjustmentReason;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly goodsReceipt: { readonly id: string; readonly number: string | null };
  readonly supplier: { readonly id: string; readonly name: string };
  readonly vatPaisa: number;
  readonly mushakNo: string | null;
  readonly mushakDate: string | null;
  readonly note: string;
  readonly journalEntryId: string;
  /** Null when the system made it (the daily check). */
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

export interface InputCreditRowDto {
  readonly goodsReceipt: {
    readonly id: string;
    readonly number: string | null;
    readonly businessDate: string;
  };
  readonly branch: BranchRefDto;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly supplierInvoiceNo: string | null;
  readonly mushakNo: string | null;
  readonly mushakDate: string | null;
  readonly supplierBin: string | null;
  readonly binStatus: string;
  readonly totalPaisa: number;
  /** VAT on the bill. */
  readonly vatPaisa: number;
  /** Input VAT claimed now: claimed at posting or late, less returns and amounts taken back. */
  readonly claimedVatPaisa: number;
  readonly status: InputCreditStatus;
  readonly problems: readonly InputCreditProblem[];
  /** The last day a blocked claim can still be made (VAT-16). */
  readonly claimDeadline: string;
  /** VAT-15: a purchase above the threshold must be paid through a bank (or MFS, cheque). */
  readonly bankPayment: {
    readonly required: boolean;
    readonly dueDate: string | null;
    readonly bankPaidPaisa: number;
    readonly otherPaidPaisa: number;
    readonly requiredPaisa: number;
  };
  readonly adjustments: readonly {
    readonly id: string;
    readonly number: string;
    readonly kind: VatAdjustmentKind;
    readonly reason: VatAdjustmentReason;
    readonly vatPaisa: number;
    readonly businessDate: string;
  }[];
}

export interface InputCreditTotalsDto {
  readonly claimedVatPaisa: number;
  readonly atRiskVatPaisa: number;
  readonly blockedVatPaisa: number;
  readonly takenBackVatPaisa: number;
}

// ---------------------------------------------------------------------------------------------
// VAT-11: Mushak-6.10 — purchase and sales invoices above the threshold in a month

export const mushak610QuerySchema = z.strictObject({
  month: vatMonthSchema,
  branchId: idSchema.optional(),
});

export const mushak610ExportQuerySchema = mushak610QuerySchema.extend({
  format: z.enum(["xlsx", "pdf"]).default("xlsx"),
});

export interface Mushak610RowDto {
  readonly documentId: string;
  /** Our number: the goods receipt or the sales invoice. */
  readonly documentNumber: string | null;
  /** The supplier's VAT invoice (Mushak-6.3) number; for sales, the invoice number. */
  readonly invoiceNo: string | null;
  readonly invoiceDate: string;
  readonly branch: BranchRefDto;
  readonly partyName: string | null;
  readonly partyAddress: string | null;
  readonly partyBin: string | null;
  /** The invoice value including VAT. */
  readonly valuePaisa: number;
  readonly vatPaisa: number;
}

export interface Mushak610Dto {
  readonly month: string;
  readonly from: string;
  readonly to: string;
  readonly branchId: string | null;
  /** Statutory `vat.mushak610ThresholdPaisa` in force at the month's end. */
  readonly thresholdPaisa: number;
  readonly purchases: readonly Mushak610RowDto[];
  readonly sales: readonly Mushak610RowDto[];
  readonly totals: {
    readonly purchaseValuePaisa: number;
    readonly purchaseVatPaisa: number;
    readonly salesValuePaisa: number;
    readonly salesVatPaisa: number;
  };
}

// ---------------------------------------------------------------------------------------------
// VAT-12: the Mushak-9.1 return

export const vatReturnQuerySchema = z.strictObject({
  month: vatMonthSchema,
  /** ORG-13: the legal entity whose return it is; default the main entity. */
  legalEntityId: idSchema.optional(),
});

export const vatReturnExportQuerySchema = vatReturnQuerySchema.extend({
  format: z.enum(["json", "xlsx"]).default("json"),
});

/** The version of the 9.1 export file layout; raised when the layout changes. */
export const VAT_RETURN_FILE_VERSION = "supershop.mushak-9.1/1";

export interface VatReturnDto {
  readonly fileVersion: typeof VAT_RETURN_FILE_VERSION;
  readonly month: string;
  readonly from: string;
  readonly to: string;
  /** The day it is due (statutory `vat.returnDueDay` of the next month). */
  readonly dueDate: string;
  readonly business: {
    readonly name: string;
    readonly bin: string | null;
    readonly vatRegistered: boolean;
  };
  /** ORG-13: the legal entity the return is for. Always set by the API. */
  readonly legalEntity?: { readonly id: string; readonly code: string; readonly name: string };
  readonly supplies: {
    /** Standard and reduced-rate supplies, gross of returns. */
    readonly byRate: readonly VatRateLineDto[];
    readonly zeroRatedPaisa: number;
    readonly exemptPaisa: number;
    readonly outputVatPaisa: number;
  };
  readonly purchases: {
    readonly claimableTaxablePaisa: number;
    readonly claimableVatPaisa: number;
    /** Purchases whose VAT cannot be claimed (shown, not credited). */
    readonly notClaimableVatPaisa: number;
    readonly inputVatPaisa: number;
  };
  readonly increasingAdjustments: {
    /** Debit notes: input VAT given back on purchase returns. */
    readonly debitNotesVatPaisa: number;
    /** Input VAT taken back: large purchases not paid through a bank. */
    readonly bankPaymentMissingPaisa: number;
    readonly totalPaisa: number;
  };
  readonly decreasingAdjustments: {
    /** Credit notes: output VAT on sales returns. */
    readonly creditNotesVatPaisa: number;
    /** Input VAT claimed late with a Mushak-6.3. */
    readonly lateClaimsPaisa: number;
    readonly totalPaisa: number;
  };
  /** Output − input + increasing − decreasing; negative is carried forward. */
  readonly netPayablePaisa: number;
  readonly notes: { readonly creditNotes: number; readonly debitNotes: number };
  readonly generatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// VAT-09: Mushak-6.2.1 — the combined purchase–sales register of a trader, by product

export const register621QuerySchema = z
  .strictObject({
    branchId: idSchema,
    from: businessDateSchema,
    to: businessDateSchema,
    variantId: idSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const register621ExportQuerySchema = z
  .strictObject({
    branchId: idSchema,
    from: businessDateSchema,
    to: businessDateSchema,
    variantId: idSchema.optional(),
    format: z.enum(["csv", "xlsx"]).default("xlsx"),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface Register621EntryDto {
  readonly businessDate: string;
  /** The stock movement type (`purchase`, `sale`, `sale_return`, `transfer_in`, …). */
  readonly type: string;
  readonly documentType: string;
  readonly documentId: string;
  readonly documentNumber: string | null;
  readonly documentDate: string | null;
  readonly partyName: string | null;
  readonly partyAddress: string | null;
  readonly partyBin: string | null;
  readonly qtyInMilli: number;
  readonly qtyOutMilli: number;
  /** Purchase or sale value without VAT (purchases, sales and their returns); else null. */
  readonly taxablePaisa: number | null;
  readonly vatPaisa: number | null;
  /** Stock value moved, at cost (signed). */
  readonly costValuePaisa: number;
  readonly balanceQtyMilli: number;
  readonly balanceValuePaisa: number;
}

export interface Register621ProductDto {
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly unitCode: string;
  };
  readonly opening: { readonly qtyMilli: number; readonly valuePaisa: number };
  readonly entries: readonly Register621EntryDto[];
  readonly totals: {
    readonly purchasedQtyMilli: number;
    readonly purchaseTaxablePaisa: number;
    readonly purchaseVatPaisa: number;
    readonly soldQtyMilli: number;
    readonly salesTaxablePaisa: number;
    readonly salesVatPaisa: number;
  };
  readonly closing: { readonly qtyMilli: number; readonly valuePaisa: number };
}

/** The 9.1 return for `month` is due on `dueDay` of the next month (the month's last day at most). */
export function vatReturnDueDate(month: string, dueDay: number): string {
  const next = monthRange(monthAfter(`${month}-01`, 1));
  const lastDay = Number(next.to.slice(8, 10));
  return `${next.from.slice(0, 8)}${String(Math.min(Math.max(dueDay, 1), lastDay)).padStart(2, "0")}`;
}

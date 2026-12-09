/**
 * Zod-free constants of `schemas/vat.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/vat.ts` re-exports them.
 */
import { divRoundHalfUp, paisa, type Paisa } from "../money";
import type {
  InputCreditStatus,
  VatAdjustmentReason,
  VatNoteKind,
  VatNoteSource,
} from "../schemas/vat";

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

export function monthRange(month: string): { from: string; to: string } {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(days).padStart(2, "0")}` };
}

/** One rate of one document: an invoice (positive) or a return against it (negative). */
/** The document a sales-register row comes from, so screens link to the right page. */
export const SALES_REGISTER_DOCUMENT_TYPES = [
  "sale",
  "sale_return",
  "transfer",
  "ad_bill",
] as const;

// ---------------------------------------------------------------------------------------------
// VAT-05: credit and debit notes

export const VAT_NOTE_KINDS = ["credit", "debit"] as const;

/** `supplier_claim`: a price-difference claim on a VAT-invoiced purchase (Mushak-6.8, D-159). */
export const VAT_NOTE_SOURCES = ["sale_return", "purchase_return", "supplier_claim"] as const;

/** Credit notes are for sale returns (6.7 style); debit notes for purchase returns (6.8 style). */
export const VAT_NOTE_KIND_OF: Readonly<Record<VatNoteSource, VatNoteKind>> = {
  sale_return: "credit",
  purchase_return: "debit",
  supplier_claim: "debit",
};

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

/** Stored values: add new ones, never rename one. */
export const VAT_ADJUSTMENT_REASONS = ["bank_payment_missing", "late_claim"] as const;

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

/** The version of the 9.1 export file layout; raised when the layout changes. */
export const VAT_RETURN_FILE_VERSION = "supershop.mushak-9.1/1";

/** The 9.1 return for `month` is due on `dueDay` of the next month (the month's last day at most). */
export function vatReturnDueDate(month: string, dueDay: number): string {
  const next = monthRange(monthAfter(`${month}-01`, 1));
  const lastDay = Number(next.to.slice(8, 10));
  return `${next.from.slice(0, 8)}${String(Math.min(Math.max(dueDay, 1), lastDay)).padStart(2, "0")}`;
}

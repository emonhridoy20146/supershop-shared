/**
 * Customers, groups, loyalty points and credit (baki) — CUS-01…04, CRD-01…10; docs/07 §8, §11.
 * Stored values: add new ones, never rename one.
 */

/** Points ledger entries (append-only): earned on sales, redeemed as payment, expired, adjusted. */
export const POINTS_ENTRY_TYPES = [
  "earn",
  "redeem",
  "reverse",
  "restore",
  "expire",
  "adjust",
] as const;
export type PointsEntryType = (typeof POINTS_ENTRY_TYPES)[number];
export const POINTS_ENTRY_TYPE_LABELS: Readonly<Record<PointsEntryType, string>> = {
  earn: "Earned on a sale",
  redeem: "Paid with points",
  reverse: "Taken back on a return",
  restore: "Given back on a return or void",
  expire: "Expired",
  adjust: "Adjusted by hand",
};

/** CRD-01: `hold` stops new credit sales but keeps collections; `blocked` closes the account. */
export const CREDIT_ACCOUNT_STATUSES = ["active", "hold", "blocked"] as const;
export type CreditAccountStatus = (typeof CREDIT_ACCOUNT_STATUSES)[number];
export const CREDIT_ACCOUNT_STATUS_LABELS: Readonly<Record<CreditAccountStatus, string>> = {
  active: "Active",
  hold: "On hold",
  blocked: "Blocked",
};

/** Customer ledger entries (append-only, CRD-05): debits raise what the customer owes. */
export const CUSTOMER_LEDGER_TYPES = [
  "opening",
  "sale",
  "return",
  "void",
  "payment",
  "adjustment",
  "write_off",
] as const;
export type CustomerLedgerType = (typeof CUSTOMER_LEDGER_TYPES)[number];

/** Open-item tracking of credit sales for allocation and ageing (CRD-06, CRD-07). */
export const CREDIT_INVOICE_STATUSES = ["open", "paid", "written_off", "void"] as const;
export type CreditInvoiceStatus = (typeof CREDIT_INVOICE_STATUSES)[number];

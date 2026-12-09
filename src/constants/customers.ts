/**
 * Zod-free constants of `schemas/customers.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/customers.ts` re-exports them.
 */
import { percentOf, type Paisa } from "../money";
import type {
  CreditAccountStatus,
  CreditAccountType,
  CreditAgeingBucket,
  PointsEntryType,
  StoreCreditEntryType,
} from "../schemas/customers";

/** CRD-13: who the credit is given to. */
export const CREDIT_ACCOUNT_TYPES = ["institutional", "staff", "partner", "household"] as const;

export const CREDIT_ACCOUNT_TYPE_LABELS: Readonly<Record<CreditAccountType, string>> = {
  institutional: "Institution (school, office, mess)",
  staff: "Staff member",
  partner: "Business partner",
  household: "Trusted household",
};

/** Points ledger entries (append-only): earned on sales, redeemed as payment, expired, adjusted. */
export const POINTS_ENTRY_TYPES = [
  "earn",
  "redeem",
  "reverse",
  "restore",
  "expire",
  "adjust",
  // POS-27 (D-195): change credited as points, taken back if the sale is voided
  "change",
] as const;

export const POINTS_ENTRY_TYPE_LABELS: Readonly<Record<PointsEntryType, string>> = {
  earn: "Earned on a sale",
  redeem: "Paid with points",
  reverse: "Taken back on a return",
  restore: "Given back on a return or void",
  expire: "Expired",
  adjust: "Adjusted by hand",
  change: "Change kept as points",
};

/** CRD-01: `hold` stops new credit sales but keeps collections; `blocked` closes the account. */
export const CREDIT_ACCOUNT_STATUSES = ["active", "hold", "blocked"] as const;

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

/** Open-item tracking of credit sales for allocation and ageing (CRD-06, CRD-07). */
export const CREDIT_INVOICE_STATUSES = ["open", "paid", "written_off", "void"] as const;

// ---------------------------------------------------------------------------------------------
// Customers and addresses (CUS-01)

export const MAX_CUSTOMER_ADDRESSES = 10;

// ---------------------------------------------------------------------------------------------
// Credit accounts (CRD-01…05, 10)

/** What an open item of a credit account comes from. */
export const CREDIT_ITEM_SOURCES = ["sale", "opening", "adjustment"] as const;

// ---------------------------------------------------------------------------------------------
// Store credit (POS-09): refunds kept for the customer's next purchase

export const STORE_CREDIT_ENTRY_TYPES = [
  "refund",
  "spend",
  "restore",
  "adjust",
  // MKT-06 wallet (D-169)
  "topup",
  "withdraw",
  "cashback",
  // SVC-03 (D-182)
  "goodwill",
  // POS-27 (D-195): change credited to the wallet, taken back if the sale is voided
  "change",
] as const;

export const STORE_CREDIT_ENTRY_TYPE_LABELS: Readonly<Record<StoreCreditEntryType, string>> = {
  refund: "Refund kept as store credit",
  spend: "Paid with store credit",
  restore: "Given back on a void or return",
  adjust: "Adjusted by hand",
  topup: "Wallet top-up",
  withdraw: "Paid out of the wallet",
  cashback: "Cashback",
  goodwill: "Goodwill from customer service",
  change: "Change kept in the wallet",
};

// ---------------------------------------------------------------------------------------------
// Collections (CRD-06): payments received from credit customers at any branch

/** Methods a credit customer can pay their dues with (not credit, points or store value). */
export const COLLECTION_METHODS = [
  "cash",
  "bkash",
  "nagad",
  "rocket",
  "card",
  "bank",
  "bangla_qr",
] as const;

// ---------------------------------------------------------------------------------------------
// CRD-07/09/12: ageing, overdue list, statement, write-off

/** CRD-07: age of each open bill in days since its date. */
export const CREDIT_AGEING_BUCKETS = ["d0to7", "d8to15", "d16to30", "d31to60", "over60"] as const;

export const CREDIT_AGEING_BUCKET_LABELS: Readonly<Record<CreditAgeingBucket, string>> = {
  d0to7: "0–7 days",
  d8to15: "8–15 days",
  d16to30: "16–30 days",
  d31to60: "31–60 days",
  over60: "Over 60 days",
};

export function creditAgeingBucket(ageDays: number): CreditAgeingBucket {
  if (ageDays <= 7) return "d0to7";
  if (ageDays <= 15) return "d8to15";
  if (ageDays <= 30) return "d16to30";
  if (ageDays <= 60) return "d31to60";
  return "over60";
}

/** The provision a bucket needs: its outstanding × its rate, half up. */
export function provisionFor(outstandingPaisa: Paisa, rateBp: number): Paisa {
  return percentOf(outstandingPaisa, rateBp);
}

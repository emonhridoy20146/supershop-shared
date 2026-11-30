/**
 * Money: cash accounts, cheques, the chart of accounts and the journal, expenses, supplier
 * payments (phase 4; docs/03-database.md "Cash, bank, accounting", docs/07 §12–13).
 */

/** ACC-01: the five classes of the chart of accounts. */
export const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** Debit-normal classes grow with debits; the others with credits. */
export function isDebitNormal(type: AccountType): boolean {
  return type === "asset" || type === "expense";
}

/** PAY-03: where money is kept. */
export const CASH_ACCOUNT_TYPES = ["till", "safe", "bank", "mfs"] as const;
export type CashAccountType = (typeof CASH_ACCOUNT_TYPES)[number];

/** PAY-06 */
export const CHEQUE_DIRECTIONS = ["issued", "received"] as const;
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number];
export const CHEQUE_STATUSES = ["pending", "cleared", "bounced", "cancelled"] as const;
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number];
export const CHEQUE_PARTY_TYPES = ["supplier", "customer", "other"] as const;
export type ChequePartyType = (typeof CHEQUE_PARTY_TYPES)[number];

/** PAY-01: how a supplier is paid. */
export const SUPPLIER_PAYMENT_METHODS = ["cash", "bank", "cheque", "mfs"] as const;
export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];

/** ACC-03/04/08: what an expense record is. */
export const EXPENSE_KINDS = ["expense", "salary", "staff_advance"] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

/** ACC-04: money the owner takes out or puts in. */
export const OWNER_TRANSACTION_TYPES = ["drawing", "capital"] as const;
export type OwnerTransactionType = (typeof OWNER_TRANSACTION_TYPES)[number];

/** OPS-01: the run log of background jobs. */
export const JOB_RUN_STATUSES = ["running", "succeeded", "failed"] as const;
export type JobRunStatus = (typeof JOB_RUN_STATUSES)[number];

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

// ---------------------------------------------------------------------------------------------
// Default chart of accounts (ACC-01). Automatic postings (docs/07 §12) find their accounts by
// `systemKey`; the owner may rename or re-code them and add their own accounts.

export const SYSTEM_ACCOUNT_KEYS = [
  "cash_tills",
  "cash_safe",
  "bank",
  "mfs_clearing",
  "card_clearing",
  "accounts_receivable",
  "inventory",
  "input_vat",
  "supplier_advances",
  "staff_advances",
  "accounts_payable",
  "output_vat",
  "store_credit",
  "capital",
  "drawings",
  "retained_earnings",
  "sales",
  "sales_returns",
  "cash_rounding",
  "other_income",
  "cogs",
  "shrinkage",
  "loyalty_expense",
  "bad_debt",
  "rent",
  "salaries",
  "utilities",
  "general_expenses",
] as const;
export type SystemAccountKey = (typeof SYSTEM_ACCOUNT_KEYS)[number];

export interface ChartAccount {
  readonly code: string;
  readonly name: string;
  readonly type: AccountType;
  readonly systemKey: SystemAccountKey;
}

export const DEFAULT_CHART_OF_ACCOUNTS: readonly ChartAccount[] = [
  { code: "1100", name: "Cash in tills", type: "asset", systemKey: "cash_tills" },
  { code: "1110", name: "Cash in safe", type: "asset", systemKey: "cash_safe" },
  { code: "1120", name: "Bank accounts", type: "asset", systemKey: "bank" },
  { code: "1130", name: "MFS and QR receipts", type: "asset", systemKey: "mfs_clearing" },
  { code: "1140", name: "Card receipts", type: "asset", systemKey: "card_clearing" },
  {
    code: "1200",
    name: "Accounts receivable (baki)",
    type: "asset",
    systemKey: "accounts_receivable",
  },
  { code: "1300", name: "Inventory", type: "asset", systemKey: "inventory" },
  { code: "1400", name: "Input VAT", type: "asset", systemKey: "input_vat" },
  { code: "1500", name: "Advances to suppliers", type: "asset", systemKey: "supplier_advances" },
  { code: "1600", name: "Advances to staff", type: "asset", systemKey: "staff_advances" },
  { code: "2100", name: "Accounts payable", type: "liability", systemKey: "accounts_payable" },
  { code: "2200", name: "Output VAT", type: "liability", systemKey: "output_vat" },
  { code: "2300", name: "Customer store credit", type: "liability", systemKey: "store_credit" },
  { code: "3100", name: "Owner's capital", type: "equity", systemKey: "capital" },
  { code: "3200", name: "Owner's drawings", type: "equity", systemKey: "drawings" },
  { code: "3300", name: "Retained earnings", type: "equity", systemKey: "retained_earnings" },
  { code: "4100", name: "Sales", type: "income", systemKey: "sales" },
  { code: "4200", name: "Sales returns", type: "income", systemKey: "sales_returns" },
  { code: "4300", name: "Cash rounding", type: "income", systemKey: "cash_rounding" },
  { code: "4900", name: "Other income", type: "income", systemKey: "other_income" },
  { code: "5100", name: "Cost of goods sold", type: "expense", systemKey: "cogs" },
  { code: "5200", name: "Shrinkage and damage", type: "expense", systemKey: "shrinkage" },
  { code: "5300", name: "Loyalty points redeemed", type: "expense", systemKey: "loyalty_expense" },
  { code: "5400", name: "Bad debts written off", type: "expense", systemKey: "bad_debt" },
  { code: "6100", name: "Rent", type: "expense", systemKey: "rent" },
  { code: "6200", name: "Salaries and wages", type: "expense", systemKey: "salaries" },
  { code: "6300", name: "Electricity, water and gas", type: "expense", systemKey: "utilities" },
  { code: "6900", name: "General expenses", type: "expense", systemKey: "general_expenses" },
];

/** The ledger account a cash account of each type posts to by default. */
export const CASH_ACCOUNT_LEDGER: Readonly<Record<CashAccountType, SystemAccountKey>> = {
  till: "cash_tills",
  safe: "cash_safe",
  bank: "bank",
  mfs: "mfs_clearing",
};

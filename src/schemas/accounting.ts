import { z } from "zod";
import {
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  positivePaisaSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, SupplierRefDto, UserRefDto } from "./purchasing";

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

// ---------------------------------------------------------------------------------------------
// Chart of accounts endpoints (ACC-01)

export const accountCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{3,8}$/, { error: "Use 3–8 digits" });

export const createAccountBodySchema = z.strictObject({
  id: idSchema,
  code: accountCodeSchema,
  name: textSchema(120),
  type: z.enum(ACCOUNT_TYPES),
  parentId: idSchema.nullable().default(null),
});
export type CreateAccountBody = z.input<typeof createAccountBodySchema>;

/** The type never changes: postings already made depend on it. */
export const updateAccountBodySchema = z
  .strictObject({
    code: accountCodeSchema.optional(),
    name: textSchema(120).optional(),
    parentId: idSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export interface AccountDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: AccountType;
  readonly parentId: string | null;
  /** Set on the accounts automatic postings use; they cannot be switched off. */
  readonly systemKey: SystemAccountKey | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** ACC-06 (core): debits and credits per account over a period, optionally for one branch. */
export const trialBalanceQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface TrialBalanceRowDto {
  readonly account: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly type: AccountType;
  };
  readonly debitPaisa: number;
  readonly creditPaisa: number;
  /** debit − credit (positive: a debit balance). */
  readonly balancePaisa: number;
}

export interface TrialBalanceDto {
  readonly from: string | null;
  readonly to: string | null;
  readonly branchId: string | null;
  readonly rows: readonly TrialBalanceRowDto[];
  readonly totalDebitPaisa: number;
  readonly totalCreditPaisa: number;
}

/** ORG-09: the fiscal year and the date up to which the books are closed (docs/07 §13). */
export const updatePeriodBodySchema = z
  .strictObject({
    fiscalYearStartMonth: z.int().min(1).max(12).optional(),
    periodLockDate: businessDateSchema.nullable().optional(),
    reason: textSchema(300),
  })
  .refine((body) => body.fiscalYearStartMonth !== undefined || body.periodLockDate !== undefined, {
    error: "Nothing to change",
  });

// ---------------------------------------------------------------------------------------------
// PAY-01/02/06: supplier payments, payables, cheques

/** The cash account types each supplier-payment method may draw on. */
export const SUPPLIER_PAYMENT_ACCOUNT_TYPES: Readonly<
  Record<SupplierPaymentMethod, readonly CashAccountType[]>
> = {
  cash: ["till", "safe"],
  bank: ["bank"],
  cheque: ["bank"],
  mfs: ["mfs"],
};

export const SUPPLIER_PAYMENT_METHOD_LABELS: Readonly<Record<SupplierPaymentMethod, string>> = {
  cash: "Cash",
  bank: "Bank transfer",
  cheque: "Cheque",
  mfs: "Mobile wallet",
};

export const allocationInputSchema = z.strictObject({
  goodsReceiptId: idSchema,
  amountPaisa: positivePaisaSchema,
});

const allocationsSchema = z
  .array(allocationInputSchema)
  .max(200)
  .refine((rows) => new Set(rows.map((row) => row.goodsReceiptId)).size === rows.length, {
    error: "Each bill once",
  });

/** The cheque written for a cheque payment (PAY-06). */
export const issuedChequeInputSchema = z
  .strictObject({
    bank: textSchema(80),
    number: issuedChequeNumberSchema(),
    issueDate: businessDateSchema.optional(),
    dueDate: businessDateSchema,
  })
  .refine((cheque) => cheque.issueDate === undefined || cheque.dueDate >= cheque.issueDate, {
    error: "The cheque date cannot be before it was written",
    path: ["dueDate"],
  });

/**
 * PAY-01: pay a supplier from one of the branch's cash accounts. Allocations apply it to posted
 * bills; whatever is left is an advance, applied to later bills with `allocate`.
 */
export const createSupplierPaymentBodySchema = z
  .strictObject({
    id: idSchema,
    supplierId: idSchema,
    method: z.enum(SUPPLIER_PAYMENT_METHODS),
    cashAccountId: idSchema,
    amountPaisa: positivePaisaSchema,
    /** Defaults to today; may be back-dated within the open period. */
    businessDate: businessDateSchema.optional(),
    reference: textSchema(80).optional(),
    note: textSchema(500).optional(),
    cheque: issuedChequeInputSchema.optional(),
    allocations: allocationsSchema.default([]),
  })
  .refine((body) => (body.method === "cheque") === (body.cheque !== undefined), {
    error: "Give the cheque details for a cheque payment, and only then",
    path: ["cheque"],
  })
  .refine((body) => body.method === "cash" || body.method === "cheque" || !!body.reference, {
    error: "Enter the bank or wallet transaction reference",
    path: ["reference"],
  });
export type CreateSupplierPaymentBody = z.input<typeof createSupplierPaymentBodySchema>;

export const allocateSupplierPaymentBodySchema = z.strictObject({
  allocations: allocationsSchema.refine((rows) => rows.length > 0, { error: "Choose a bill" }),
});

export const voidSupplierPaymentBodySchema = z.strictObject({
  reason: textSchema(300),
});

export const supplierPaymentListQuerySchema = listQuerySchema({
  sort: ["businessDate", "createdAt", "number", "amountPaisa"],
  defaultSort: "-createdAt",
  filters: {
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    method: z.enum(SUPPLIER_PAYMENT_METHODS).optional(),
    /** `advance`: payments with an amount still unallocated. */
    state: z.enum(["all", "active", "voided", "advance"]).default("all"),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface SupplierPaymentAllocationDto {
  readonly id: string;
  readonly goodsReceipt: {
    readonly id: string;
    readonly number: string | null;
    readonly supplierInvoiceNo: string | null;
  };
  readonly amountPaisa: number;
  readonly createdAt: string;
}

export interface SupplierPaymentDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly method: SupplierPaymentMethod;
  readonly cashAccount: {
    readonly id: string;
    readonly name: string;
    readonly type: CashAccountType;
  };
  readonly amountPaisa: number;
  readonly allocatedPaisa: number;
  readonly unallocatedPaisa: number;
  readonly reference: string | null;
  readonly note: string | null;
  readonly cheque: ChequeRefDto | null;
  readonly allocations: readonly SupplierPaymentAllocationDto[];
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly voidedAt: string | null;
  readonly voidedBy: UserRefDto | null;
  readonly voidReason: string | null;
}

export type SupplierPaymentListItemDto = Omit<SupplierPaymentDto, "allocations">;

/** A posted bill that is not fully paid (PAY-01 allocation, PAY-02 ageing and calendar). */
export interface OpenBillDto {
  readonly id: string;
  readonly number: string | null;
  readonly supplierInvoiceNo: string | null;
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  /** Bill date + the supplier's payment terms. */
  readonly dueDate: string;
  readonly totalPaisa: number;
  readonly returnedPaisa: number;
  readonly paidPaisa: number;
  readonly openPaisa: number;
  /** Days past the due date at `asOf` (0 or less: not yet due). */
  readonly daysOverdue: number;
}

export const openBillsQuerySchema = z.strictObject({
  supplierId: idSchema.optional(),
  branchId: idSchema.optional(),
  asOf: businessDateSchema.optional(),
});

/** PAY-02: payable ageing by days past due. */
export const PAYABLE_AGEING_BUCKETS = ["notDue", "d1to30", "d31to60", "d61to90", "over90"] as const;
export type PayableAgeingBucket = (typeof PAYABLE_AGEING_BUCKETS)[number];

export function payableAgeingBucket(daysOverdue: number): PayableAgeingBucket {
  if (daysOverdue <= 0) return "notDue";
  if (daysOverdue <= 30) return "d1to30";
  if (daysOverdue <= 60) return "d31to60";
  if (daysOverdue <= 90) return "d61to90";
  return "over90";
}

export const payableAgeingQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  asOf: businessDateSchema.optional(),
});

export interface PayableAgeingRowDto {
  readonly supplier: SupplierRefDto;
  readonly buckets: Readonly<Record<PayableAgeingBucket, number>>;
  readonly openPaisa: number;
  /** Unallocated payments (advances) at the same branches. */
  readonly advancePaisa: number;
  readonly bills: number;
}

export interface PayableAgeingDto {
  readonly asOf: string;
  readonly branchId: string | null;
  readonly rows: readonly PayableAgeingRowDto[];
  readonly totals: Readonly<Record<PayableAgeingBucket, number>> & {
    readonly openPaisa: number;
    readonly advancePaisa: number;
  };
}

export const paymentCalendarQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
  })
  .refine((query) => query.from <= query.to, ORDERED_RANGE_ERROR);

/** PAY-02: what falls due each day — open bills and issued cheques still pending. */
export interface PaymentCalendarDayDto {
  readonly date: string;
  readonly bills: readonly OpenBillDto[];
  readonly cheques: readonly ChequeDto[];
  readonly billsPaisa: number;
  readonly chequesPaisa: number;
}

export interface PaymentCalendarDto {
  readonly from: string;
  readonly to: string;
  /** Open bills already past due before `from`. */
  readonly overdue: { readonly bills: number; readonly openPaisa: number };
  readonly days: readonly PaymentCalendarDayDto[];
}

/** PAY-06: a cheque received or written outside a supplier payment. */
export const createChequeBodySchema = z
  .strictObject({
    id: idSchema,
    direction: z.enum(CHEQUE_DIRECTIONS),
    partyType: z.enum(CHEQUE_PARTY_TYPES),
    partyId: idSchema.nullable().default(null),
    partyName: textSchema(120),
    bank: textSchema(80),
    number: issuedChequeNumberSchema(),
    amountPaisa: positivePaisaSchema,
    issueDate: businessDateSchema,
    dueDate: businessDateSchema,
    cashAccountId: idSchema.nullable().default(null),
    note: textSchema(300).optional(),
  })
  .refine((body) => body.dueDate >= body.issueDate, {
    error: "The cheque date cannot be before it was written",
    path: ["dueDate"],
  })
  .refine((body) => (body.partyType === "other") === (body.partyId === null), {
    error: "Choose the supplier or customer",
    path: ["partyId"],
  });

function issuedChequeNumberSchema() {
  return z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z-]{4,20}$/, { error: "Use 4–20 letters or digits" });
}

export const updateChequeStatusBodySchema = z.strictObject({
  status: z.enum(["cleared", "bounced", "cancelled"]),
  /** The bank account it cleared into (received) or from (issued), if not set before. */
  cashAccountId: idSchema.optional(),
  note: textSchema(300).optional(),
});

export const chequeListQuerySchema = listQuerySchema({
  sort: ["dueDate", "issueDate", "createdAt", "amountPaisa"],
  defaultSort: "dueDate",
  filters: {
    direction: z.enum(CHEQUE_DIRECTIONS).optional(),
    status: z.enum(CHEQUE_STATUSES).optional(),
    partyType: z.enum(CHEQUE_PARTY_TYPES).optional(),
    partyId: idSchema.optional(),
    branchId: idSchema.optional(),
    dueFrom: businessDateSchema.optional(),
    dueTo: businessDateSchema.optional(),
  },
}).refine((query) => !query.dueFrom || !query.dueTo || query.dueFrom <= query.dueTo, {
  error: "The start date must be on or before the end date",
  path: ["dueTo"],
});

export interface ChequeRefDto {
  readonly id: string;
  readonly bank: string;
  readonly number: string;
  readonly dueDate: string;
  readonly status: ChequeStatus;
}

export interface ChequeDto extends ChequeRefDto {
  readonly branch: BranchRefDto | null;
  readonly direction: ChequeDirection;
  readonly partyType: ChequePartyType;
  readonly partyId: string | null;
  readonly partyName: string;
  readonly amountPaisa: number;
  readonly issueDate: string;
  readonly cashAccount: { readonly id: string; readonly name: string } | null;
  readonly statusChangedAt: string | null;
  readonly statusNote: string | null;
  /** The supplier payment it pays, for cheques written through PAY-01. */
  readonly supplierPaymentId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

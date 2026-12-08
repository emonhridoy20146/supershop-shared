import { z } from "zod";
import { addPaisa, paisa } from "../money";
import {
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativePaisaSchema,
  ORDERED_RANGE_ERROR,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { MFS_PAYMENT_METHODS } from "../pricing/constants";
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
  "cod_receivable",
  "accounts_receivable",
  "doubtful_debt_provision",
  "inventory",
  "input_vat",
  "supplier_advances",
  "staff_advances",
  "inter_branch",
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
  "input_vat_adjustments",
  "shrinkage",
  "loyalty_expense",
  "bad_debt",
  "doubtful_debt_expense",
  "rent",
  "salaries",
  "utilities",
  "general_expenses",
  // SRM-03/04/05 (D-135)
  "rebates_receivable",
  "supplier_income",
  "consignment_payable",
  // D-159 (Q-SRM1): rebates and price allowances on purchases reduce cost of sales
  "purchase_rebates",
  // D-159 (Q-ORG13): sales between the owner's legal entities
  "intercompany_receivable",
  "intercompany_payable",
  "intercompany_sales",
  // FIN-02/09 (D-139)
  "fixed_assets",
  "accumulated_depreciation",
  "loans_payable",
  "depreciation",
  "loan_interest",
  "asset_disposal",
  // FIN-08 (D-142)
  "vds_payable",
  "tds_payable",
  // HRM-07/10 (D-145)
  "salaries_payable",
  "payroll_deductions",
  // HRM-17 (D-154)
  "salary_tax_payable",
  // FIN-13/20 (D-150)
  "rou_assets",
  "rou_accumulated_depreciation",
  "lease_liabilities",
  "lease_interest",
  "rou_depreciation",
  // CMP-04 (D-155)
  "fines_penalties",
  "advance_tax",
  "income_tax_payable",
  // MKT-05 gift cards (D-169)
  "gift_card_liability",
  "gift_card_breakage",
  // FIN-15 (D-205): IFRS 15 loyalty points
  "loyalty_liability",
  "loyalty_breakage",
  // INT-01, PAY-07, ONL-14 online payments (D-170)
  "gateway_clearing",
  "order_prepayments",
  "gateway_fees",
  "courier_charges",
  // PAY-11 (D-203): chargebacks the acquirer took back
  "payment_dispute_losses",
  // SVC-03 (D-182): goodwill given to customers by customer service
  "customer_goodwill",
  // PRC-15/16/19 (D-191): what promotion funders owe, and the income it is
  "funder_receivable",
  "promotion_funding_income",
  // FRN-03/04 (D-220): what investor stores' investors are owed, their share, charges recovered
  "investor_payable",
  "investor_profit_share",
  "investor_charge_recoveries",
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
  {
    code: "1135",
    name: "Cash on delivery to collect",
    type: "asset",
    systemKey: "cod_receivable",
  },
  { code: "1140", name: "Card receipts", type: "asset", systemKey: "card_clearing" },
  {
    code: "1150",
    name: "Promotion funding receivable (banks, MFS, suppliers)",
    type: "asset",
    systemKey: "funder_receivable",
  },
  {
    code: "1145",
    name: "Online payment gateway receipts",
    type: "asset",
    systemKey: "gateway_clearing",
  },
  {
    code: "1200",
    name: "Accounts receivable (baki)",
    type: "asset",
    systemKey: "accounts_receivable",
  },
  {
    code: "1210",
    name: "Provision for doubtful debts",
    type: "asset",
    systemKey: "doubtful_debt_provision",
  },
  {
    code: "1220",
    name: "Supplier rebates and claims receivable",
    type: "asset",
    systemKey: "rebates_receivable",
  },
  {
    code: "1230",
    name: "Inter-company receivables",
    type: "asset",
    systemKey: "intercompany_receivable",
  },
  { code: "1300", name: "Inventory", type: "asset", systemKey: "inventory" },
  {
    code: "1990",
    name: "Inter-branch current account",
    type: "asset",
    systemKey: "inter_branch",
  },
  { code: "1400", name: "Input VAT", type: "asset", systemKey: "input_vat" },
  { code: "1500", name: "Advances to suppliers", type: "asset", systemKey: "supplier_advances" },
  { code: "1600", name: "Advances to staff", type: "asset", systemKey: "staff_advances" },
  { code: "1700", name: "Fixed assets", type: "asset", systemKey: "fixed_assets" },
  {
    code: "1790",
    name: "Accumulated depreciation",
    type: "asset",
    systemKey: "accumulated_depreciation",
  },
  { code: "2100", name: "Accounts payable", type: "liability", systemKey: "accounts_payable" },
  {
    code: "2150",
    name: "Consignment goods payable",
    type: "liability",
    systemKey: "consignment_payable",
  },
  {
    code: "2160",
    name: "Inter-company payables",
    type: "liability",
    systemKey: "intercompany_payable",
  },
  { code: "2200", name: "Output VAT", type: "liability", systemKey: "output_vat" },
  {
    code: "2210",
    name: "VAT deducted at source payable",
    type: "liability",
    systemKey: "vds_payable",
  },
  {
    code: "2220",
    name: "Tax deducted at source payable",
    type: "liability",
    systemKey: "tds_payable",
  },
  { code: "2300", name: "Customer store credit", type: "liability", systemKey: "store_credit" },
  {
    code: "2310",
    name: "Gift cards outstanding",
    type: "liability",
    systemKey: "gift_card_liability",
  },
  {
    code: "2330",
    name: "Loyalty points deferred revenue",
    type: "liability",
    systemKey: "loyalty_liability",
  },
  {
    code: "2340",
    name: "Investor store accounts",
    type: "liability",
    systemKey: "investor_payable",
  },
  {
    code: "2320",
    name: "Online order prepayments",
    type: "liability",
    systemKey: "order_prepayments",
  },
  { code: "2400", name: "Loans payable", type: "liability", systemKey: "loans_payable" },
  { code: "1250", name: "Advance tax paid", type: "asset", systemKey: "advance_tax" },
  { code: "1750", name: "Right-of-use assets", type: "asset", systemKey: "rou_assets" },
  {
    code: "1760",
    name: "Right-of-use accumulated depreciation",
    type: "asset",
    systemKey: "rou_accumulated_depreciation",
  },
  { code: "2230", name: "Income tax payable", type: "liability", systemKey: "income_tax_payable" },
  { code: "2500", name: "Salaries payable", type: "liability", systemKey: "salaries_payable" },
  {
    code: "2520",
    name: "Income tax withheld from salaries",
    type: "liability",
    systemKey: "salary_tax_payable",
  },
  { code: "2600", name: "Lease liabilities", type: "liability", systemKey: "lease_liabilities" },
  {
    code: "2510",
    name: "Payroll deductions payable",
    type: "liability",
    systemKey: "payroll_deductions",
  },
  { code: "3100", name: "Owner's capital", type: "equity", systemKey: "capital" },
  { code: "3200", name: "Owner's drawings", type: "equity", systemKey: "drawings" },
  { code: "3300", name: "Retained earnings", type: "equity", systemKey: "retained_earnings" },
  { code: "4100", name: "Sales", type: "income", systemKey: "sales" },
  {
    code: "4110",
    name: "Inter-company sales",
    type: "income",
    systemKey: "intercompany_sales",
  },
  { code: "4200", name: "Sales returns", type: "income", systemKey: "sales_returns" },
  { code: "4300", name: "Cash rounding", type: "income", systemKey: "cash_rounding" },
  {
    code: "4400",
    name: "Promotion funding from partners",
    type: "income",
    systemKey: "promotion_funding_income",
  },
  {
    code: "4500",
    name: "Charges recovered from investors",
    type: "income",
    systemKey: "investor_charge_recoveries",
  },
  { code: "4900", name: "Other income", type: "income", systemKey: "other_income" },
  {
    code: "4910",
    name: "Supplier rebates, claims and allowances",
    type: "income",
    systemKey: "supplier_income",
  },
  {
    code: "4920",
    name: "Gain or loss on asset disposal",
    type: "income",
    systemKey: "asset_disposal",
  },
  {
    code: "4930",
    name: "Gift card breakage (expired balances)",
    type: "income",
    systemKey: "gift_card_breakage",
  },
  {
    code: "4940",
    name: "Loyalty points breakage (expired points)",
    type: "income",
    systemKey: "loyalty_breakage",
  },
  { code: "5100", name: "Cost of goods sold", type: "expense", systemKey: "cogs" },
  {
    code: "5110",
    name: "Supplier rebates and price allowances (reduce cost of sales)",
    type: "expense",
    systemKey: "purchase_rebates",
  },
  {
    code: "5150",
    name: "Input VAT taken back and recovered",
    type: "expense",
    systemKey: "input_vat_adjustments",
  },
  { code: "5200", name: "Shrinkage and damage", type: "expense", systemKey: "shrinkage" },
  { code: "5300", name: "Loyalty points redeemed", type: "expense", systemKey: "loyalty_expense" },
  { code: "5400", name: "Bad debts written off", type: "expense", systemKey: "bad_debt" },
  {
    code: "5410",
    name: "Doubtful debts provided for",
    type: "expense",
    systemKey: "doubtful_debt_expense",
  },
  { code: "6100", name: "Rent", type: "expense", systemKey: "rent" },
  { code: "6200", name: "Salaries and wages", type: "expense", systemKey: "salaries" },
  { code: "6300", name: "Electricity, water and gas", type: "expense", systemKey: "utilities" },
  { code: "6400", name: "Depreciation", type: "expense", systemKey: "depreciation" },
  { code: "6500", name: "Loan interest", type: "expense", systemKey: "loan_interest" },
  { code: "6510", name: "Lease interest", type: "expense", systemKey: "lease_interest" },
  {
    code: "6410",
    name: "Right-of-use depreciation",
    type: "expense",
    systemKey: "rou_depreciation",
  },
  { code: "6600", name: "Payment gateway charges", type: "expense", systemKey: "gateway_fees" },
  { code: "6610", name: "Courier charges", type: "expense", systemKey: "courier_charges" },
  { code: "6620", name: "Customer goodwill", type: "expense", systemKey: "customer_goodwill" },
  {
    code: "6630",
    name: "Payment disputes lost",
    type: "expense",
    systemKey: "payment_dispute_losses",
  },
  {
    code: "6700",
    name: "Investor store profit share",
    type: "expense",
    systemKey: "investor_profit_share",
  },
  { code: "6800", name: "Fines and penalties", type: "expense", systemKey: "fines_penalties" },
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
    /**
     * FIN-08: withholding rules to apply (when withholding is switched on). The amount above is
     * what is settled with the supplier; the cash paid is that less what is withheld.
     */
    withholdingRuleIds: z.array(idSchema).max(4).default([]),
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
  /** FIN-08: withheld at source from this payment. Always set by the API. */
  readonly withheldPaisa?: number;
  /** FIN-08: what left the cash account (amount − withheld). Always set by the API. */
  readonly paidPaisa?: number;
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

// ---------------------------------------------------------------------------------------------
// PAY-03/04/05: cash accounts, transfers and deposits, cash position, MFS verification

export const CASH_ACCOUNT_TYPE_LABELS: Readonly<Record<CashAccountType, string>> = {
  till: "Counter tills",
  safe: "Safe",
  bank: "Bank account",
  mfs: "Mobile wallet",
};

/** Tills and safes always belong to a branch; banks and wallets may be company-wide. */
export function cashAccountNeedsBranch(type: CashAccountType): boolean {
  return type === "till" || type === "safe";
}

/**
 * PAY-03: a bank account or a mobile wallet (each gets its own ledger sub-account). Every branch
 * has its till and safe from the day it is created; opening cash in a safe is owner capital.
 */
export const createCashAccountBodySchema = z
  .strictObject({
    id: idSchema,
    type: z.enum(["bank", "mfs"]),
    name: textSchema(80),
    /** Null: a company-level account. */
    branchId: idSchema.nullable(),
    bankName: textSchema(80).optional(),
    accountNo: z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z -]{3,30}$/, { error: "Use 3–30 letters or digits" })
      .optional(),
    /** What the account holds today; posted against capital. */
    openingBalancePaisa: nonNegativePaisaSchema.optional(),
  })
  .refine((body) => body.type !== "bank" || !!body.bankName, {
    error: "Enter the bank",
    path: ["bankName"],
  });
export type CreateCashAccountBody = z.input<typeof createCashAccountBodySchema>;

export const updateCashAccountBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    bankName: textSchema(80).nullable().optional(),
    accountNo: z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z -]{3,30}$/, { error: "Use 3–30 letters or digits" })
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) =>
      body.name !== undefined ||
      body.bankName !== undefined ||
      body.accountNo !== undefined ||
      body.isActive !== undefined,
    { error: "Nothing to change" },
  );

export const cashAccountListQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  type: z.enum(CASH_ACCOUNT_TYPES).optional(),
  status: z.enum(["active", "inactive", "all"]).default("active"),
});

export interface CashAccountDto {
  readonly id: string;
  readonly type: CashAccountType;
  readonly name: string;
  readonly branch: BranchRefDto | null;
  readonly bankName: string | null;
  readonly accountNo: string | null;
  readonly ledgerAccount: { readonly id: string; readonly code: string; readonly name: string };
  /** The ledger balance (debit − credit) of what it holds, from the journal. */
  readonly balancePaisa: number;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** PAY-03/04: money moved between two cash accounts; safe or till → bank is a deposit. */
export const createCashTransferBodySchema = z
  .strictObject({
    id: idSchema,
    fromAccountId: idSchema,
    toAccountId: idSchema,
    amountPaisa: positivePaisaSchema,
    businessDate: businessDateSchema.optional(),
    /** Deposit slip or bank transaction number. */
    reference: textSchema(80).optional(),
    note: textSchema(300).optional(),
  })
  .refine((body) => body.fromAccountId !== body.toAccountId, {
    error: "Choose two different accounts",
    path: ["toAccountId"],
  });

export const cashTransferListQuerySchema = listQuerySchema({
  sort: ["businessDate", "createdAt", "amountPaisa"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    accountId: idSchema.optional(),
    /** `deposit`: cash (safe or till) into a bank account. */
    kind: z.enum(["all", "deposit"]).default("all"),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CashTransferDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto | null;
  readonly from: { readonly id: string; readonly name: string; readonly type: CashAccountType };
  readonly to: { readonly id: string; readonly name: string; readonly type: CashAccountType };
  readonly isDeposit: boolean;
  readonly amountPaisa: number;
  readonly businessDate: string;
  readonly reference: string | null;
  readonly note: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

/** PAY-04: a branch's cash, account by account, for one business date. */
export const cashPositionQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  date: businessDateSchema.optional(),
});

export interface CashPositionRowDto {
  readonly account: { readonly id: string; readonly name: string; readonly type: CashAccountType };
  readonly openingPaisa: number;
  readonly inPaisa: number;
  readonly outPaisa: number;
  readonly closingPaisa: number;
}

export interface CashPositionDto {
  readonly branch: BranchRefDto;
  readonly date: string;
  readonly rows: readonly CashPositionRowDto[];
  readonly byType: Readonly<Record<CashAccountType, number>>;
  readonly totalClosingPaisa: number;
  /** MFS takings of the day not yet matched to the wallet statement (PAY-05). */
  readonly unverifiedMfs: { readonly count: number; readonly amountPaisa: number };
  /** Deposits made that day. */
  readonly depositsPaisa: number;
}

/** PAY-05: the wallet and QR methods whose transaction ids are matched to statements. */

/** PAY-05: wallet payments and Bangla QR, all settled through MFS clearing. */
export const MFS_VERIFY_METHODS = [...MFS_PAYMENT_METHODS, "bangla_qr"] as const;
export type MfsVerifyMethod = (typeof MFS_VERIFY_METHODS)[number];

export const MFS_PAYMENT_SOURCES = ["sale", "customer_payment", "stored_value"] as const;
export type MfsPaymentSource = (typeof MFS_PAYMENT_SOURCES)[number];

export const mfsPaymentListQuerySchema = listQuerySchema({
  sort: ["at", "amountPaisa"],
  defaultSort: "-at",
  filters: {
    branchId: idSchema.optional(),
    method: z.enum(MFS_VERIFY_METHODS).optional(),
    status: z.enum(["unverified", "verified", "all"]).default("unverified"),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface MfsPaymentDto {
  /** `sale:<paymentId>:<soldAt>`, `customer_payment:<id>` or `stored_value:<id>`: pass it back to verify. */
  readonly key: string;
  readonly source: MfsPaymentSource;
  readonly documentId: string;
  readonly documentNumber: string | null;
  readonly branch: BranchRefDto;
  readonly method: MfsVerifyMethod;
  readonly amountPaisa: number;
  readonly reference: string | null;
  readonly at: string;
  readonly verifiedAt: string | null;
  readonly verifiedBy: UserRefDto | null;
}

export const verifyMfsPaymentsBodySchema = z.strictObject({
  /** The wallet the money reached: verified takings move from MFS clearing into it. */
  cashAccountId: idSchema,
  keys: z
    .array(z.string().min(10).max(120))
    .min(1)
    .max(500)
    .refine((keys) => new Set(keys).size === keys.length, { error: "Each payment once" }),
});

// ---------------------------------------------------------------------------------------------
// ACC-03/04/05/08: expenses, recurring expenses, owner drawings and capital, manual journals

export const EXPENSE_KIND_LABELS: Readonly<Record<ExpenseKind, string>> = {
  expense: "Expense",
  salary: "Salary",
  staff_advance: "Staff advance",
};

/** Created on first use; the owner adds more, each on an expense account. */
export const DEFAULT_EXPENSE_CATEGORIES: readonly {
  readonly name: string;
  readonly systemKey: SystemAccountKey;
}[] = [
  { name: "Rent", systemKey: "rent" },
  { name: "Salaries and wages", systemKey: "salaries" },
  { name: "Electricity, water and gas", systemKey: "utilities" },
  { name: "General expenses", systemKey: "general_expenses" },
];

export const createExpenseCategoryBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(80),
  /** An expense account of the chart. */
  accountId: idSchema,
});

export const updateExpenseCategoryBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    accountId: idSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (body) =>
      body.name !== undefined || body.accountId !== undefined || body.isActive !== undefined,
    { error: "Nothing to change" },
  );

export interface ExpenseCategoryDto {
  readonly id: string;
  readonly name: string;
  readonly account: { readonly id: string; readonly code: string; readonly name: string };
  readonly isActive: boolean;
}

export const createExpenseBodySchema = z
  .strictObject({
    id: idSchema,
    kind: z.enum(EXPENSE_KINDS).default("expense"),
    categoryId: idSchema,
    amountPaisa: positivePaisaSchema,
    cashAccountId: idSchema,
    businessDate: businessDateSchema.optional(),
    payee: textSchema(120).optional(),
    /** ACC-08: whose salary or advance. */
    staffUserId: idSchema.optional(),
    note: textSchema(500).optional(),
    attachmentFileId: idSchema.optional(),
    /** FIN-05: the department the expense is charged to. */
    costCentreId: idSchema.optional(),
  })
  .refine((body) => (body.kind === "expense") === (body.staffUserId === undefined), {
    error: "Choose the staff member for a salary or advance, and only then",
    path: ["staffUserId"],
  });
export type CreateExpenseBody = z.input<typeof createExpenseBodySchema>;

export const reverseDocumentBodySchema = z.strictObject({
  reason: textSchema(300),
});

export const expenseListQuerySchema = listQuerySchema({
  sort: ["businessDate", "createdAt", "amountPaisa"],
  defaultSort: "-businessDate",
  filters: {
    branchId: idSchema.optional(),
    kind: z.enum(EXPENSE_KINDS).optional(),
    categoryId: idSchema.optional(),
    staffUserId: idSchema.optional(),
    state: z.enum(["all", "active", "reversed"]).default("all"),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface ExpenseDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly kind: ExpenseKind;
  readonly category: { readonly id: string; readonly name: string };
  readonly businessDate: string;
  readonly amountPaisa: number;
  readonly cashAccount: {
    readonly id: string;
    readonly name: string;
    readonly type: CashAccountType;
  };
  readonly payee: string | null;
  readonly staff: UserRefDto | null;
  readonly note: string | null;
  readonly attachment: { readonly id: string; readonly url: string } | null;
  /** FIN-05. Always set by the API. */
  readonly costCentre?: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  } | null;
  readonly recurringId: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly reversedAt: string | null;
  readonly reversedBy: UserRefDto | null;
  readonly reversalReason: string | null;
}

/** Expenses that repeat monthly; generated on their day (or the next run after it). */
export const createRecurringExpenseBodySchema = z.strictObject({
  id: idSchema,
  categoryId: idSchema,
  amountPaisa: positivePaisaSchema,
  dayOfMonth: z.int().min(1).max(28),
  cashAccountId: idSchema,
  payee: textSchema(120).optional(),
  note: textSchema(500).optional(),
});

export const updateRecurringExpenseBodySchema = z
  .strictObject({
    categoryId: idSchema.optional(),
    amountPaisa: positivePaisaSchema.optional(),
    dayOfMonth: z.int().min(1).max(28).optional(),
    cashAccountId: idSchema.optional(),
    payee: textSchema(120).nullable().optional(),
    note: textSchema(500).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    error: "Nothing to change",
  });

export const recurringExpenseListQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  status: z.enum(["active", "inactive", "all"]).default("active"),
});

export interface RecurringExpenseDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly category: { readonly id: string; readonly name: string };
  readonly amountPaisa: number;
  readonly dayOfMonth: number;
  readonly cashAccount: {
    readonly id: string;
    readonly name: string;
    readonly type: CashAccountType;
  };
  readonly payee: string | null;
  readonly note: string | null;
  readonly isActive: boolean;
  readonly lastGeneratedOn: string | null;
  /** The next date it will be generated for. */
  readonly nextDueOn: string;
}

export const generateRecurringBodySchema = z.strictObject({
  branchId: idSchema.optional(),
});

export interface GenerateRecurringResultDto {
  readonly created: number;
  readonly expenseIds: readonly string[];
  /** Due items that could not be generated (e.g. the safe was short), with the reason. */
  readonly skipped: readonly { readonly recurringId: string; readonly reason: string }[];
}

/** The day a monthly item falls on in a month (`dayOfMonth` ≤ 28, so every month has it). */
export function recurringDueDate(yearMonth: string, dayOfMonth: number): string {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) throw new RangeError("yearMonth is YYYY-MM");
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28) {
    throw new RangeError("dayOfMonth is 1–28");
  }
  return `${yearMonth}-${String(dayOfMonth).padStart(2, "0")}`;
}

/**
 * The due dates from the month after `lastGeneratedOn` (or the month of `createdOn`, on or after
 * that day) up to `today`, oldest first.
 */
export function recurringDueDates(input: {
  readonly dayOfMonth: number;
  readonly createdOn: string;
  readonly lastGeneratedOn: string | null;
  readonly today: string;
}): string[] {
  const out: string[] = [];
  let month = (input.lastGeneratedOn ?? input.createdOn).slice(0, 7);
  if (input.lastGeneratedOn) month = nextMonth(month);
  for (let guard = 0; guard < 240; guard += 1) {
    const due = recurringDueDate(month, input.dayOfMonth);
    if (due > input.today) break;
    if (input.lastGeneratedOn !== null || due >= input.createdOn) out.push(due);
    month = nextMonth(month);
  }
  return out;
}

function nextMonth(yearMonth: string): string {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5, 7));
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

/** ACC-04 */
export const createOwnerTransactionBodySchema = z.strictObject({
  id: idSchema,
  type: z.enum(OWNER_TRANSACTION_TYPES),
  cashAccountId: idSchema,
  amountPaisa: positivePaisaSchema,
  businessDate: businessDateSchema.optional(),
  note: textSchema(300).optional(),
});

export const ownerTransactionListQuerySchema = listQuerySchema({
  sort: ["businessDate", "createdAt", "amountPaisa"],
  defaultSort: "-businessDate",
  filters: {
    branchId: idSchema.optional(),
    type: z.enum(OWNER_TRANSACTION_TYPES).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface OwnerTransactionDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto | null;
  readonly type: OwnerTransactionType;
  readonly cashAccount: {
    readonly id: string;
    readonly name: string;
    readonly type: CashAccountType;
  };
  readonly amountPaisa: number;
  readonly businessDate: string;
  readonly note: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

/**
 * ACC-05: accounts a manual journal may not touch — their balances belong to a sub-ledger
 * (stock, customer and supplier ledgers, drawers, store credit) and a journal would part them.
 */
export const SUBLEDGER_ACCOUNT_KEYS = [
  "inventory",
  "accounts_receivable",
  "accounts_payable",
  "supplier_advances",
  "store_credit",
  "gift_card_liability",
  "cash_tills",
  // Balanced by the posting service between branches (D-119); never posted by hand.
  "inter_branch",
  // Online orders: posted at packing, cleared at delivery settlement (D-122).
  "cod_receivable",
  // D-159 (Q-ORG13): posted by inter-company sales, cleared by their settlements.
  "intercompany_receivable",
  "intercompany_payable",
] as const satisfies readonly SystemAccountKey[];

const journalLineInputSchema = z
  .strictObject({
    accountId: idSchema,
    debitPaisa: nonNegativePaisaSchema.default(paisa(0)),
    creditPaisa: nonNegativePaisaSchema.default(paisa(0)),
    memo: textSchema(200).optional(),
    branchId: idSchema.nullable().optional(),
    /** FIN-05: the cost centre (department) the line belongs to. */
    costCentreId: idSchema.nullable().optional(),
  })
  .refine((line) => line.debitPaisa > 0 !== line.creditPaisa > 0, {
    error: "Each line is a debit or a credit",
  });

export const createJournalEntryBodySchema = z
  .strictObject({
    id: idSchema,
    businessDate: businessDateSchema,
    /** Null: a company-level entry. */
    branchId: idSchema.nullable(),
    memo: textSchema(300),
    lines: z.array(journalLineInputSchema).min(2).max(100),
  })
  .refine(
    (body) =>
      addPaisa(...body.lines.map((line) => line.debitPaisa)) ===
      addPaisa(...body.lines.map((line) => line.creditPaisa)),
    { error: "Debits and credits must be equal", path: ["lines"] },
  );
export type CreateJournalEntryBody = z.input<typeof createJournalEntryBodySchema>;

export const journalEntryListQuerySchema = listQuerySchema({
  sort: ["businessDate", "postedAt", "number"],
  defaultSort: "-postedAt",
  filters: {
    branchId: idSchema.optional(),
    sourceType: textSchema(40).optional(),
    accountId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface JournalLineDto {
  readonly lineNo: number;
  readonly account: { readonly id: string; readonly code: string; readonly name: string };
  readonly branchId: string | null;
  readonly debitPaisa: number;
  readonly creditPaisa: number;
  readonly memo: string | null;
  /** FIN-05. Always set by the API. */
  readonly costCentre?: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  } | null;
}

export interface JournalEntryDto {
  readonly id: string;
  readonly number: string;
  readonly businessDate: string;
  readonly branch: BranchRefDto | null;
  readonly sourceType: string;
  readonly sourceId: string | null;
  readonly memo: string | null;
  readonly reversalOfId: string | null;
  readonly reversedById: string | null;
  readonly postedAt: string;
  readonly postedBy: UserRefDto | null;
  readonly totalPaisa: number;
  readonly lines: readonly JournalLineDto[];
}

// Cash-flow statement and cash forecast (FIN-07; task 7.14 part 2c, D-180) -----------------------

/** Where a ledger account's cash movements belong (IAS 7); `cash` accounts are the cash itself. */
export const CASH_FLOW_ACTIVITIES = ["operating", "investing", "financing"] as const;
export type CashFlowActivity = (typeof CASH_FLOW_ACTIVITIES)[number];
export const CASH_FLOW_ACTIVITY_LABELS: Readonly<Record<CashFlowActivity, string>> = {
  operating: "Operating activities",
  investing: "Investing activities",
  financing: "Financing activities",
};

/**
 * Each system account: cash and cash equivalents, or the activity whose cash it explains.
 * Interest paid is operating (IAS 7 allows either; one choice, kept). Accounts the user adds
 * follow their nearest system parent, else their type (equity: financing; the rest: operating).
 */
export const CASH_FLOW_CLASS: Readonly<Record<SystemAccountKey, CashFlowActivity | "cash">> = {
  cash_tills: "cash",
  cash_safe: "cash",
  bank: "cash",
  mfs_clearing: "cash",
  card_clearing: "cash",
  gateway_clearing: "cash",
  cod_receivable: "operating",
  accounts_receivable: "operating",
  doubtful_debt_provision: "operating",
  inventory: "operating",
  input_vat: "operating",
  supplier_advances: "operating",
  staff_advances: "operating",
  inter_branch: "operating",
  accounts_payable: "operating",
  output_vat: "operating",
  store_credit: "operating",
  capital: "financing",
  drawings: "financing",
  retained_earnings: "financing",
  sales: "operating",
  sales_returns: "operating",
  cash_rounding: "operating",
  other_income: "operating",
  cogs: "operating",
  input_vat_adjustments: "operating",
  shrinkage: "operating",
  loyalty_expense: "operating",
  bad_debt: "operating",
  doubtful_debt_expense: "operating",
  rent: "operating",
  salaries: "operating",
  utilities: "operating",
  general_expenses: "operating",
  rebates_receivable: "operating",
  supplier_income: "operating",
  consignment_payable: "operating",
  purchase_rebates: "operating",
  intercompany_receivable: "financing",
  intercompany_payable: "financing",
  intercompany_sales: "operating",
  fixed_assets: "investing",
  accumulated_depreciation: "investing",
  loans_payable: "financing",
  depreciation: "operating",
  loan_interest: "operating",
  asset_disposal: "investing",
  vds_payable: "operating",
  tds_payable: "operating",
  salaries_payable: "operating",
  payroll_deductions: "operating",
  salary_tax_payable: "operating",
  rou_assets: "investing",
  rou_accumulated_depreciation: "investing",
  lease_liabilities: "financing",
  lease_interest: "operating",
  rou_depreciation: "operating",
  fines_penalties: "operating",
  advance_tax: "operating",
  income_tax_payable: "operating",
  gift_card_liability: "operating",
  gift_card_breakage: "operating",
  loyalty_liability: "operating",
  loyalty_breakage: "operating",
  order_prepayments: "operating",
  gateway_fees: "operating",
  courier_charges: "operating",
  customer_goodwill: "operating",
  payment_dispute_losses: "operating",
  funder_receivable: "operating",
  promotion_funding_income: "operating",
  investor_payable: "operating",
  investor_profit_share: "operating",
  investor_charge_recoveries: "operating",
};

export const cashFlowStatementQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
  })
  .refine((query) => query.to >= query.from, {
    path: ["to"],
    error: "The period ends before it starts",
  });

export interface CashFlowLineDto {
  readonly account: { readonly id: string; readonly code: string; readonly name: string };
  readonly inflowPaisa: number;
  readonly outflowPaisa: number;
  readonly netPaisa: number;
}

export interface CashFlowStatementDto {
  readonly from: string;
  readonly to: string;
  readonly openingPaisa: number;
  readonly sections: readonly {
    readonly activity: CashFlowActivity;
    readonly lines: readonly CashFlowLineDto[];
    readonly netPaisa: number;
  }[];
  readonly netChangePaisa: number;
  readonly closingPaisa: number;
  /** Opening + net change equals the cash accounts' closing balance. */
  readonly reconciled: boolean;
}

export const CASH_FORECAST_SOURCES = [
  "receivables",
  "cheques_in",
  "payables",
  "cheques_out",
  "loans",
  "recurring_expenses",
  "payroll",
] as const;
export type CashForecastSource = (typeof CASH_FORECAST_SOURCES)[number];
export const CASH_FORECAST_SOURCE_LABELS: Readonly<Record<CashForecastSource, string>> = {
  receivables: "Customer credit due",
  cheques_in: "Cheques received, to clear",
  payables: "Supplier bills due",
  cheques_out: "Cheques issued, to clear",
  loans: "Loan instalments",
  recurring_expenses: "Recurring expenses",
  payroll: "Payroll (last month's net pay)",
};
export const CASH_FORECAST_INFLOWS: readonly CashForecastSource[] = ["receivables", "cheques_in"];

export const cashForecastQuerySchema = z.strictObject({
  days: z.coerce.number().int().min(7).max(180).default(30),
  bucket: z.enum(["day", "week"]).default("week"),
  branchId: idSchema.optional(),
});

export interface CashForecastBucketDto {
  readonly from: string;
  readonly to: string;
  readonly inflows: Readonly<Partial<Record<CashForecastSource, number>>>;
  readonly outflows: Readonly<Partial<Record<CashForecastSource, number>>>;
  readonly netPaisa: number;
  readonly closingPaisa: number;
}

export interface CashForecastDto {
  readonly asOf: string;
  readonly days: number;
  readonly openingPaisa: number;
  readonly buckets: readonly CashForecastBucketDto[];
  readonly closingPaisa: number;
  /** The lowest closing balance of a bucket, and when. */
  readonly lowest: { readonly date: string; readonly balancePaisa: number };
  /** Already past due: counted on the first day. */
  readonly overdueReceivablesPaisa: number;
  readonly overduePayablesPaisa: number;
}

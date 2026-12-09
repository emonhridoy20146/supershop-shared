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

import type { BranchRefDto, SupplierRefDto, UserRefDto } from "./purchasing";
import {
  ACCOUNT_TYPES,
  CASH_ACCOUNT_TYPES,
  CHEQUE_DIRECTIONS,
  CHEQUE_PARTY_TYPES,
  CHEQUE_STATUSES,
  EXPENSE_KINDS,
  MFS_VERIFY_METHODS,
  OWNER_TRANSACTION_TYPES,
  SUPPLIER_PAYMENT_METHODS,
  type CASH_FLOW_ACTIVITIES,
  type CASH_FORECAST_SOURCES,
  type JOB_RUN_STATUSES,
  type MFS_PAYMENT_SOURCES,
  type PAYABLE_AGEING_BUCKETS,
  type SYSTEM_ACCOUNT_KEYS,
} from "../constants/accounting";
export {
  ACCOUNT_TYPES,
  CASH_ACCOUNT_LEDGER,
  CASH_ACCOUNT_TYPES,
  CASH_ACCOUNT_TYPE_LABELS,
  CASH_FLOW_ACTIVITIES,
  CASH_FLOW_ACTIVITY_LABELS,
  CASH_FLOW_CLASS,
  CASH_FORECAST_INFLOWS,
  CASH_FORECAST_SOURCES,
  CASH_FORECAST_SOURCE_LABELS,
  CHEQUE_DIRECTIONS,
  CHEQUE_PARTY_TYPES,
  CHEQUE_STATUSES,
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_EXPENSE_CATEGORIES,
  EXPENSE_KINDS,
  EXPENSE_KIND_LABELS,
  JOB_RUN_STATUSES,
  MFS_PAYMENT_SOURCES,
  MFS_VERIFY_METHODS,
  OWNER_TRANSACTION_TYPES,
  PAYABLE_AGEING_BUCKETS,
  SUBLEDGER_ACCOUNT_KEYS,
  SUPPLIER_PAYMENT_ACCOUNT_TYPES,
  SUPPLIER_PAYMENT_METHODS,
  SUPPLIER_PAYMENT_METHOD_LABELS,
  SYSTEM_ACCOUNT_KEYS,
  cashAccountNeedsBranch,
  isDebitNormal,
  payableAgeingBucket,
  recurringDueDate,
  recurringDueDates,
} from "../constants/accounting";
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type CashAccountType = (typeof CASH_ACCOUNT_TYPES)[number];
export type ChequeDirection = (typeof CHEQUE_DIRECTIONS)[number];
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number];
export type ChequePartyType = (typeof CHEQUE_PARTY_TYPES)[number];
export type SupplierPaymentMethod = (typeof SUPPLIER_PAYMENT_METHODS)[number];
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export type OwnerTransactionType = (typeof OWNER_TRANSACTION_TYPES)[number];
export type JobRunStatus = (typeof JOB_RUN_STATUSES)[number];
export type SystemAccountKey = (typeof SYSTEM_ACCOUNT_KEYS)[number];

export interface ChartAccount {
  readonly code: string;
  readonly name: string;
  readonly type: AccountType;
  readonly systemKey: SystemAccountKey;
}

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
export type PayableAgeingBucket = (typeof PAYABLE_AGEING_BUCKETS)[number];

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
export type MfsVerifyMethod = (typeof MFS_VERIFY_METHODS)[number];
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
export type CashFlowActivity = (typeof CASH_FLOW_ACTIVITIES)[number];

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
export type CashForecastSource = (typeof CASH_FORECAST_SOURCES)[number];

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

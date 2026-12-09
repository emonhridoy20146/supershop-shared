/**
 * Customers, groups, loyalty points and credit (baki) — CUS-01…04, CRD-01…10; docs/07 §8, §11.
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { addPaisa, percentOf, type Paisa } from "../money";
import {
  activeFilterSchema,
  basisPointsSchema,
  bdMobileSchema,
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { SALE_CHANNELS, type SaleChannel } from "../pricing/constants";
import { guardianSchema } from "./privacy";
import { emailSchema } from "./credentials";

/** CRD-13: who the credit is given to. */
export const CREDIT_ACCOUNT_TYPES = ["institutional", "staff", "partner", "household"] as const;
export type CreditAccountType = (typeof CREDIT_ACCOUNT_TYPES)[number];
export const CREDIT_ACCOUNT_TYPE_LABELS: Readonly<Record<CreditAccountType, string>> = {
  institutional: "Institution (school, office, mess)",
  staff: "Staff member",
  partner: "Business partner",
  household: "Trusted household",
};

/** CRD-14: where and how much an account may buy on credit. */
const creditScopeShape = {
  accountType: z.enum(CREDIT_ACCOUNT_TYPES),
  /** Empty: every branch. */
  allowedBranchIds: z
    .array(idSchema)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, { error: "List each branch once" }),
  allowedChannels: z
    .array(z.enum(SALE_CHANNELS))
    .min(1, { error: "Allow at least one channel" })
    .refine((channels) => new Set(channels).size === channels.length, {
      error: "List each channel once",
    }),
  /** The most one bill may put on credit; null: no per-bill maximum. */
  maxPerSalePaisa: positivePaisaSchema.nullable(),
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
export type PointsEntryType = (typeof POINTS_ENTRY_TYPES)[number];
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

// ---------------------------------------------------------------------------------------------
// Customer groups (CUS-04)

export const createCustomerGroupBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(60),
  /** Member discount competing with promotions per line (null = none). */
  discountBp: basisPointsSchema.min(1).nullable().default(null),
});
export type CreateCustomerGroupBody = z.input<typeof createCustomerGroupBodySchema>;

export const updateCustomerGroupBodySchema = z
  .strictObject({
    name: textSchema(60).optional(),
    discountBp: basisPointsSchema.min(1).nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateCustomerGroupBody = z.input<typeof updateCustomerGroupBodySchema>;

export const customerGroupListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: { status: activeFilterSchema },
});

export interface CustomerGroupDto {
  readonly id: string;
  readonly name: string;
  readonly discountBp: number | null;
  readonly isActive: boolean;
  readonly customerCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Customers and addresses (CUS-01)

export const MAX_CUSTOMER_ADDRESSES = 10;

/** Latitude/longitude in degrees with at most 6 decimals (about 10 cm), stored as numeric(9,6). */
const coordinateSchema = (limit: number) =>
  z
    .number()
    .min(-limit)
    .max(limit)
    .refine((value) => Math.round(value * 1e6) === value * 1e6, {
      error: "Use at most 6 decimals",
    });

const addressShape = {
  label: textSchema(40),
  line: textSchema(300),
  area: nullableTextSchema(120).default(null),
  lat: coordinateSchema(90).nullable().default(null),
  lng: coordinateSchema(180).nullable().default(null),
  isDefault: z.boolean().default(false),
};

export const customerAddressBodySchema = z
  .strictObject({ id: idSchema, ...addressShape })
  .refine((address) => (address.lat === null) === (address.lng === null), {
    error: "Give both latitude and longitude, or neither",
    path: ["lng"],
  });
export type CustomerAddressBody = z.input<typeof customerAddressBodySchema>;

export const updateCustomerAddressBodySchema = z
  .strictObject({
    label: textSchema(40).optional(),
    line: textSchema(300).optional(),
    area: nullableTextSchema(120).optional(),
    lat: coordinateSchema(90).nullable().optional(),
    lng: coordinateSchema(180).nullable().optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const customerAddressParamsSchema = z.strictObject({
  id: idSchema,
  addressId: idSchema,
});

/** A past date of birth (MKT-04). */
export const birthDateSchema = businessDateSchema.refine(
  (date) => date >= "1900-01-01" && Date.parse(`${date}T00:00:00Z`) <= Date.now(),
  { error: "Enter a date of birth in the past" },
);

export const createCustomerBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(120),
    /** Normalised `01XXXXXXXXX`; unique among customers. */
    phone: bdMobileSchema.nullable().default(null),
    email: emailSchema.nullable().default(null),
    groupId: idSchema.nullable().default(null),
    marketingConsent: z.boolean().default(false),
    /** CUS-07 (D-197): joins the loyalty programme (a consent record; points need it). */
    loyaltyConsent: z.boolean().default(false),
    /** CUS-13 (D-197): the parent or guardian giving a minor's marketing / loyalty "yes". */
    guardian: guardianSchema.nullable().default(null),
    notes: nullableTextSchema(1000).default(null),
    /** MKT-04: for the birthday automation (YYYY-MM-DD; the year may be a guess). */
    birthDate: birthDateSchema.nullable().default(null),
    addresses: z.array(customerAddressBodySchema).max(MAX_CUSTOMER_ADDRESSES).default([]),
  })
  .refine((body) => body.addresses.filter((a) => a.isDefault).length <= 1, {
    error: "Only one address can be the default",
    path: ["addresses"],
  });
export type CreateCustomerBody = z.input<typeof createCustomerBodySchema>;

export const updateCustomerBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    phone: bdMobileSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    groupId: idSchema.nullable().optional(),
    marketingConsent: z.boolean().optional(),
    loyaltyConsent: z.boolean().optional(),
    /** CUS-13: the guardian for a consent this change grants; not a field of the customer. */
    guardian: guardianSchema.nullable().optional(),
    notes: nullableTextSchema(1000).optional(),
    birthDate: birthDateSchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince" && key !== "guardian"),
    { error: "Nothing to change" },
  );
export type UpdateCustomerBody = z.input<typeof updateCustomerBodySchema>;

export const customerListQuerySchema = listQuerySchema({
  sort: ["name", "code", "createdAt"],
  defaultSort: "name",
  filters: {
    status: activeFilterSchema,
    groupId: idSchema.optional(),
    homeBranchId: idSchema.optional(),
  },
});

/** POS lookup by phone number or customer code. */
export const customerLookupQuerySchema = z
  .strictObject({
    phone: bdMobileSchema.optional(),
    code: z.string().trim().toUpperCase().max(20).optional(),
  })
  .refine((query) => (query.phone === undefined) !== (query.code === undefined), {
    error: "Give a phone number or a customer code",
  });

export interface CustomerAddressDto {
  readonly id: string;
  readonly label: string;
  readonly line: string;
  readonly area: string | null;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly isDefault: boolean;
}

export interface CustomerDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly group: {
    readonly id: string;
    readonly name: string;
    readonly discountBp: number | null;
  } | null;
  /** MKT-01 (task 7.6): the membership tier held now (active, not run out). */
  readonly tier?: {
    readonly id: string;
    readonly name: string;
    readonly validUntil: string;
  } | null;
  readonly marketingConsent: boolean;
  /** CUS-07 (D-197): has said yes to the loyalty programme (as it counts now, CUS-13). */
  readonly loyaltyConsent?: boolean;
  readonly notes: string | null;
  /** MKT-04 (task 7.6); hidden when the customer is shown masked. */
  readonly birthDate?: string | null;
  readonly homeBranch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly isActive: boolean;
  readonly pointsBalance: number;
  /** Present with `credit.view` when the customer has a credit account. */
  readonly credit?: {
    readonly status: CreditAccountStatus;
    readonly limitPaisa: number;
    readonly balancePaisa: number;
    readonly overdueSince: string | null;
  } | null;
  readonly addresses: readonly CustomerAddressDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
  /**
   * True when the caller lacks `customer.view_details` (AUTH-14): name and phone are masked,
   * e-mail and notes are null, addresses empty and credit left out. Points stay.
   */
  readonly masked?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Loyalty points (CUS-03)

/** A hand adjustment (`points.adjust`): positive adds points, negative takes them away. */
export const adjustPointsBodySchema = z.strictObject({
  /** Idempotency key: the id of the ledger row. */
  id: idSchema,
  points: z
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((points) => points !== 0, { error: "Give a number of points other than zero" }),
  reason: textSchema(300),
});
export type AdjustPointsBody = z.input<typeof adjustPointsBodySchema>;

export const pointsLedgerQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    ...dateRangeQueryShape,
    type: z.enum(POINTS_ENTRY_TYPES).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PointsEntryDto {
  readonly id: string;
  readonly type: PointsEntryType;
  readonly points: number;
  readonly balanceAfter: number;
  readonly businessDate: string;
  /** Earned lots: the first day the points can no longer be used. */
  readonly expiresOn: string | null;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly note: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface PointsSummaryDto {
  readonly balance: number;
  /** Points that expire within the next 30 days if not used (FIFO). */
  readonly expiringSoon: number;
  readonly nextExpiryOn: string | null;
}

// ---------------------------------------------------------------------------------------------
// Purchase history (CUS-02)

export const customerSalesQuerySchema = listQuerySchema({
  sort: ["soldAt"],
  defaultSort: "-soldAt",
  filters: { ...dateRangeQueryShape, branchId: idSchema.optional() },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CustomerSaleDto {
  readonly id: string;
  readonly invoiceNo: string;
  readonly soldAt: string;
  readonly businessDate: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly status: "completed" | "voided";
  readonly totalPaisa: number;
  readonly creditPaisa: number;
  readonly pointsEarned: number;
  readonly pointsRedeemed: number;
  readonly itemCount: number;
}

export interface CustomerSalesSummaryDto {
  readonly saleCount: number;
  readonly totalPaisa: number;
  readonly firstSaleAt: string | null;
  readonly lastSaleAt: string | null;
}

// ---------------------------------------------------------------------------------------------
// Credit accounts (CRD-01…05, 10)

/** What an open item of a credit account comes from. */
export const CREDIT_ITEM_SOURCES = ["sale", "opening", "adjustment"] as const;
export type CreditItemSource = (typeof CREDIT_ITEM_SOURCES)[number];

const creditTermsShape = {
  /** Days until a credit sale falls due (CRD-01). */
  termsDays: z.int().min(0).max(365),
  /** Days past due before new credit sales are refused (docs/07 §8.2). */
  graceDays: z.int().min(0).max(365),
};

export const openCreditAccountBodySchema = z.strictObject({
  customerId: idSchema,
  limitPaisa: nonNegativePaisaSchema,
  termsDays: creditTermsShape.termsDays.default(30),
  graceDays: creditTermsShape.graceDays.default(0),
  accountType: creditScopeShape.accountType.default("household"),
  allowedBranchIds: creditScopeShape.allowedBranchIds.default([]),
  allowedChannels: creditScopeShape.allowedChannels.default([...SALE_CHANNELS]),
  maxPerSalePaisa: creditScopeShape.maxPerSalePaisa.default(null),
  reason: textSchema(300),
});
export type OpenCreditAccountBody = z.input<typeof openCreditAccountBodySchema>;

export const updateCreditAccountBodySchema = z
  .strictObject({
    termsDays: creditTermsShape.termsDays.optional(),
    graceDays: creditTermsShape.graceDays.optional(),
    accountType: creditScopeShape.accountType.optional(),
    allowedBranchIds: creditScopeShape.allowedBranchIds.optional(),
    allowedChannels: creditScopeShape.allowedChannels.optional(),
    maxPerSalePaisa: creditScopeShape.maxPerSalePaisa.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

/** CRD-02: only with `credit.limit.update`, always with a reason. */
export const changeCreditLimitBodySchema = z.strictObject({
  limitPaisa: nonNegativePaisaSchema,
  reason: textSchema(300),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

export const changeCreditStatusBodySchema = z.strictObject({
  status: z.enum(CREDIT_ACCOUNT_STATUSES),
  reason: textSchema(300),
});

/** Debts from before the system (the paper baki khata), each with its own due date. */
export const creditOpeningBalanceBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: positivePaisaSchema,
  /** When the old bill was due; past dates are allowed. */
  dueDate: businessDateSchema,
  /** The bill or khata page it comes from. */
  reference: textSchema(60),
  reason: textSchema(300),
});

/**
 * A correction of the balance with a reason. A debit adds an open item; a credit settles open
 * items oldest first (and needs `credit.write_off`: it lowers what the customer owes).
 */
export const creditAdjustmentBodySchema = z
  .strictObject({
    id: idSchema,
    direction: z.enum(["debit", "credit"]),
    amountPaisa: positivePaisaSchema,
    dueDate: businessDateSchema.nullable().default(null),
    reference: textSchema(60),
    reason: textSchema(300),
  })
  .refine((body) => body.direction === "credit" || body.dueDate !== null, {
    error: "Give the date the amount falls due",
    path: ["dueDate"],
  })
  .refine((body) => body.direction === "debit" || body.dueDate === null, {
    error: "A credit adjustment has no due date",
    path: ["dueDate"],
  });

export const creditCheckBodySchema = z.strictObject({
  /** The credit part of the bill being rung up. */
  amountPaisa: positivePaisaSchema,
  /** CRD-14: where the bill is made; the acting branch and the POS when left out. */
  channel: z.enum(SALE_CHANNELS).default("pos"),
});

export const creditAccountListQuerySchema = listQuerySchema({
  sort: ["name", "balance", "overdueSince", "createdAt"],
  defaultSort: "name",
  filters: {
    status: z.enum([...CREDIT_ACCOUNT_STATUSES, "all"]).default("all"),
    overdue: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    withBalance: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  },
});

export const creditLedgerQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "createdAt",
  filters: { ...dateRangeQueryShape },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const creditOpenItemsQuerySchema = listQuerySchema({
  sort: ["dueDate", "businessDate"],
  defaultSort: "dueDate",
  filters: {
    status: z.enum([...CREDIT_INVOICE_STATUSES, "all"]).default("open"),
  },
});

export interface CreditAccountDto {
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  };
  readonly status: CreditAccountStatus;
  readonly statusReason: string | null;
  /** CRD-18: the hold was put on automatically and comes off once cleared. Always set by the API. */
  readonly autoHold?: boolean;
  readonly limitPaisa: number;
  readonly termsDays: number;
  readonly graceDays: number;
  /** What the customer owes now. */
  readonly balancePaisa: number;
  /** `limit − balance`, never below zero. */
  readonly availablePaisa: number;
  /** Earliest due date of an open item that is past due. */
  readonly overdueSince: string | null;
  /** True when an open item is past due by more than the grace days: new credit is refused. */
  readonly overdueBlocked: boolean;
  readonly openItemCount: number;
  /** CRD-13/14/15. Always set by the API. */
  readonly accountType?: CreditAccountType;
  readonly allowedBranchIds?: readonly string[];
  readonly allowedChannels?: readonly SaleChannel[];
  readonly maxPerSalePaisa?: number | null;
  /** Credit held by bills put aside at counters (and, later, open app orders). */
  readonly heldPaisa?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreditLimitChangeDto {
  readonly id: string;
  readonly oldLimitPaisa: number | null;
  readonly newLimitPaisa: number;
  readonly reason: string;
  readonly changedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface CustomerLedgerEntryDto {
  readonly id: string;
  readonly type: CustomerLedgerType;
  readonly businessDate: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly debitPaisa: number;
  readonly creditPaisa: number;
  readonly balanceAfterPaisa: number;
  readonly dueDate: string | null;
  readonly note: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

/** CRD-05 statement page: the balance before the period and the entries in it. */
export interface CustomerLedgerPageDto {
  readonly openingBalancePaisa: number;
  readonly closingBalancePaisa: number;
  readonly entries: readonly CustomerLedgerEntryDto[];
}

export interface CreditItemDto {
  readonly id: string;
  readonly source: CreditItemSource;
  readonly saleId: string | null;
  readonly reference: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly businessDate: string;
  readonly dueDate: string;
  readonly amountPaisa: number;
  readonly paidPaisa: number;
  readonly creditedPaisa: number;
  readonly outstandingPaisa: number;
  readonly status: CreditInvoiceStatus;
  /** Days past the due date today (0 when not yet due). */
  readonly daysOverdue: number;
}

export type CreditCheckProblem =
  | "CREDIT_ACCOUNT_INACTIVE"
  | "CREDIT_LIMIT"
  | "CREDIT_OVERDUE"
  | "CREDIT_BRANCH_NOT_ALLOWED"
  | "CREDIT_CHANNEL_NOT_ALLOWED"
  | "CREDIT_OVER_SALE_MAX";

/** What the POS shows before a credit payment (CRD-03, CRD-04). */
export interface CreditCheckDto {
  readonly allowed: boolean;
  readonly problems: readonly CreditCheckProblem[];
  /** A manager PIN can approve it (limit or overdue, within the ceiling; never a closed account). */
  readonly overridable: boolean;
  readonly status: CreditAccountStatus | null;
  readonly limitPaisa: number;
  readonly balancePaisa: number;
  readonly availablePaisa: number;
  /** The most an approved override may bring the balance to (`limit × (1 + ceiling)`). */
  readonly overrideCeilingPaisa: number;
  readonly overdueSince: string | null;
}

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
export type StoreCreditEntryType = (typeof STORE_CREDIT_ENTRY_TYPES)[number];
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
export type CollectionMethod = (typeof COLLECTION_METHODS)[number];

export const createCustomerPaymentBodySchema = z
  .strictObject({
    id: idSchema,
    customerId: idSchema,
    method: z.enum(COLLECTION_METHODS),
    amountPaisa: positivePaisaSchema,
    /** MFS transaction id, card approval code or bank reference. */
    reference: nullableTextSchema(60).default(null),
    notes: nullableTextSchema(300).default(null),
    /** Chosen bills; empty = oldest first (docs/07 §8.5). */
    allocations: z
      .array(z.strictObject({ itemId: idSchema, amountPaisa: positivePaisaSchema }))
      .max(200)
      .default([]),
  })
  .refine((body) => body.method === "cash" || body.reference !== null, {
    error: "Give the transaction or approval reference",
    path: ["reference"],
  })
  .refine(
    (body) =>
      body.allocations.length === 0 ||
      addPaisa(...body.allocations.map((a) => a.amountPaisa)) === body.amountPaisa,
    { error: "The bills chosen must add up to the amount", path: ["allocations"] },
  );
export type CreateCustomerPaymentBody = z.input<typeof createCustomerPaymentBodySchema>;

export const customerPaymentListQuerySchema = listQuerySchema({
  sort: ["createdAt", "amountPaisa"],
  defaultSort: "-createdAt",
  filters: {
    ...dateRangeQueryShape,
    customerId: idSchema.optional(),
    method: z.enum(COLLECTION_METHODS).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CustomerPaymentDto {
  readonly id: string;
  readonly number: string;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly businessDate: string;
  readonly method: CollectionMethod;
  readonly amountPaisa: number;
  readonly reference: string | null;
  readonly notes: string | null;
  readonly allocations: readonly {
    readonly itemId: string;
    readonly reference: string;
    readonly amountPaisa: number;
  }[];
  readonly shiftId: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------------------------
// CRD-07/09/12: ageing, overdue list, statement, write-off

/** CRD-07: age of each open bill in days since its date. */
export const CREDIT_AGEING_BUCKETS = ["d0to7", "d8to15", "d16to30", "d31to60", "over60"] as const;
export type CreditAgeingBucket = (typeof CREDIT_AGEING_BUCKETS)[number];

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

export const creditAgeingQuerySchema = z.strictObject({
  /** Bills made at this branch (one limit applies everywhere; this narrows the report). */
  branchId: idSchema.optional(),
  asOf: businessDateSchema.optional(),
});

export interface CreditAgeingRowDto {
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  };
  readonly buckets: Readonly<Record<CreditAgeingBucket, number>>;
  readonly outstandingPaisa: number;
  readonly overduePaisa: number;
  readonly oldestDueDate: string | null;
  readonly items: number;
}

export interface CreditAgeingDto {
  readonly asOf: string;
  readonly branchId: string | null;
  readonly rows: readonly CreditAgeingRowDto[];
  readonly totals: Readonly<Record<CreditAgeingBucket, number>> & {
    readonly outstandingPaisa: number;
    readonly overduePaisa: number;
  };
}

export const creditOverdueQuerySchema = listQuerySchema({
  sort: ["dueDate", "outstandingPaisa"],
  defaultSort: "dueDate",
  filters: {
    branchId: idSchema.optional(),
    /** At least this many days past due. */
    minDaysOverdue: z.coerce.number().int().min(1).max(3650).default(1),
  },
});

export interface CreditOverdueItemDto extends CreditItemDto {
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  };
}

/** CRD-09: a statement for a period, printable and shareable as a PDF. */
export const customerStatementQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CustomerStatementDto {
  readonly business: {
    readonly name: string;
    readonly address: string | null;
    readonly phone: string | null;
    readonly bin: string | null;
  };
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  };
  readonly from: string | null;
  readonly to: string;
  readonly limitPaisa: number;
  readonly openingBalancePaisa: number;
  readonly debitsPaisa: number;
  readonly creditsPaisa: number;
  readonly closingBalancePaisa: number;
  readonly entries: readonly CustomerLedgerEntryDto[];
  /** What is open on `to`, with its age. */
  readonly openItems: readonly CreditItemDto[];
  readonly ageing: Readonly<Record<CreditAgeingBucket, number>>;
  readonly generatedAt: string;
}

/**
 * CRD-12: write off bad debt (owner). Names the bills and amounts, or writes off everything the
 * customer owes when `items` is left out.
 */
export const creditWriteOffBodySchema = z.strictObject({
  id: idSchema,
  items: z
    .array(z.strictObject({ itemId: idSchema, amountPaisa: positivePaisaSchema }))
    .min(1)
    .max(200)
    .refine((rows) => new Set(rows.map((row) => row.itemId)).size === rows.length, {
      error: "Each bill once",
    })
    .optional(),
  reason: textSchema(300),
});

// ---------------------------------------------------------------------------------------------
// CRD-22: doubtful-debt provision (separate from write-off)

export const creditProvisionBodySchema = z.strictObject({
  id: idSchema,
  /** Defaults to today. */
  asOf: businessDateSchema.optional(),
  reason: textSchema(300),
});

export const creditProvisionListQuerySchema = listQuerySchema({
  sort: ["asOf"],
  defaultSort: "-asOf",
});

export const creditProvisionPreviewQuerySchema = z.strictObject({
  asOf: businessDateSchema.optional(),
});

export interface CreditProvisionBucketDto {
  readonly bucket: CreditAgeingBucket;
  readonly outstandingPaisa: number;
  readonly rateBp: number;
  readonly requiredPaisa: number;
}

export interface CreditProvisionBranchDto {
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly requiredPaisa: number;
  readonly currentPaisa: number;
  readonly changePaisa: number;
}

export interface CreditProvisionPreviewDto {
  readonly asOf: string;
  /** Rates in force, by bucket (`credit.provisionRatesBp`). */
  readonly buckets: readonly CreditProvisionBucketDto[];
  /** The provision is held by branch, like the receivables it covers. */
  readonly branches: readonly CreditProvisionBranchDto[];
  /** What the provision should be now. */
  readonly requiredPaisa: number;
  /** What the provision account holds now. */
  readonly currentPaisa: number;
  /** Posted as expense (positive) or released (negative). */
  readonly changePaisa: number;
}

export interface CreditProvisionDto extends CreditProvisionPreviewDto {
  readonly id: string;
  readonly reason: string;
  readonly journalEntryId: string;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

/** The provision a bucket needs: its outstanding × its rate, half up. */
export function provisionFor(outstandingPaisa: Paisa, rateBp: number): Paisa {
  return percentOf(outstandingPaisa, rateBp);
}

/** CRD-17: the hashed, expiring link in the monthly statement SMS (public, D-125). */
export const statementTokenParamSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, { error: "Invalid link" }),
});

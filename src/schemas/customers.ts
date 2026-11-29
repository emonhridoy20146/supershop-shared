/**
 * Customers, groups, loyalty points and credit (baki) — CUS-01…04, CRD-01…10; docs/07 §8, §11.
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import {
  activeFilterSchema,
  basisPointsSchema,
  bdMobileSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";
import { emailSchema } from "./users";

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

export const createCustomerBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(120),
    /** Normalised `01XXXXXXXXX`; unique among customers. */
    phone: bdMobileSchema.nullable().default(null),
    email: emailSchema.nullable().default(null),
    groupId: idSchema.nullable().default(null),
    marketingConsent: z.boolean().default(false),
    notes: nullableTextSchema(1000).default(null),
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
    notes: nullableTextSchema(1000).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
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
  readonly marketingConsent: boolean;
  readonly notes: string | null;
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

/**
 * Suppliers (PUR-01, PUR-02, PAY-10): master data, bank and MFS accounts, the supplier–product
 * list, and the supplier ledger (amounts owed; append-only, docs/03-database.md).
 */
import { z } from "zod";
import { paisa } from "../money";
import { binSchema, tinSchema } from "./org";
import { emailSchema } from "./credentials";
import {
  activeFilterSchema,
  bdMobileSchema,
  bdPhoneSchema,
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  paisaSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";

export const supplierCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,11}$/, { error: "Use 2–12 letters, digits or dashes" });

/** Bangladesh Bank routing number: 9 digits (bank, district and branch). */
export const routingNumberSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{9}$/, { error: "A routing number has 9 digits" }));

export const bankAccountNumberSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6,20}$/, { error: "Use 6 to 20 digits" }));

export const MFS_PROVIDERS = ["bkash", "nagad", "rocket", "upay"] as const;
export type MfsProvider = (typeof MFS_PROVIDERS)[number];
export const MFS_PROVIDER_LABELS: Readonly<Record<MfsProvider, string>> = {
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  upay: "Upay",
};

export const SUPPLIER_ACCOUNT_TYPES = ["bank", "mfs"] as const;
export type SupplierAccountType = (typeof SUPPLIER_ACCOUNT_TYPES)[number];

const bankAccountShape = {
  type: z.literal("bank"),
  bankName: textSchema(100),
  branchName: textSchema(100),
  accountName: textSchema(120),
  accountNo: bankAccountNumberSchema,
  routingNo: routingNumberSchema,
  isDefault: z.boolean().default(false),
};

const mfsAccountShape = {
  type: z.literal("mfs"),
  provider: z.enum(MFS_PROVIDERS),
  accountName: textSchema(120),
  accountNo: bdMobileSchema,
  isDefault: z.boolean().default(false),
};

/** A payout account: bank (with routing number, PAY-10) or a mobile wallet. */
export const supplierAccountInputSchema = z.discriminatedUnion("type", [
  z.strictObject(bankAccountShape),
  z.strictObject(mfsAccountShape),
]);
export type SupplierAccountInput = z.output<typeof supplierAccountInputSchema>;

export const addSupplierAccountBodySchema = z.discriminatedUnion("type", [
  z.strictObject({ id: idSchema, ...bankAccountShape }),
  z.strictObject({ id: idSchema, ...mfsAccountShape }),
]);

/**
 * D-159 (Q-SRM2): who bears the loss of consignment goods (damage, theft, count losses,
 * destruction) — the store pays for it like a sale (default), the supplier does not bill it, or
 * the supplier bears `consignmentSupplierShareBp` of it.
 */
export const CONSIGNMENT_SHRINKAGE_BEARERS = ["store", "supplier", "shared"] as const;
export type ConsignmentShrinkageBearer = (typeof CONSIGNMENT_SHRINKAGE_BEARERS)[number];

export const createSupplierBodySchema = z
  .strictObject({
    id: idSchema,
    /** Generated (`S00012`) when omitted. */
    code: supplierCodeSchema.optional(),
    name: textSchema(160),
    legalName: nullableTextSchema(200).default(null),
    contactPerson: nullableTextSchema(120).default(null),
    phone: bdPhoneSchema.nullable().default(null),
    email: emailSchema.nullable().default(null),
    address: nullableTextSchema(500).default(null),
    bin: binSchema.nullable().default(null),
    tin: tinSchema.nullable().default(null),
    tradeLicenceNo: nullableTextSchema(60).default(null),
    /** FIN-18: the last day the supplier's PSR (proof of return submission) covers. */
    psrValidUntil: businessDateSchema.nullable().default(null),
    /** SUP-14: licence numbers and expiries. */
    tradeLicenceExpiresOn: businessDateSchema.nullable().default(null),
    bfsaRegNo: nullableTextSchema(60).default(null),
    bfsaExpiresOn: businessDateSchema.nullable().default(null),
    bstiLicenceNo: nullableTextSchema(60).default(null),
    bstiExpiresOn: businessDateSchema.nullable().default(null),
    /** 7.X1: wholesale drug licence (DGDA); medicines are received only while it is in force. */
    drugLicenceNo: nullableTextSchema(60).default(null),
    drugLicenceExpiresOn: businessDateSchema.nullable().default(null),
    paymentTermsDays: z.int().min(0).max(365).default(0),
    notes: nullableTextSchema(2000).default(null),
    portalShowStock: z.boolean().default(false),
    /** SUP-18 (D-211): the supplier sees the demand forecast and open order plan of its products. */
    portalShareForecast: z.boolean().default(false),
    /** SRM-09: supplies on consignment (needs `consignment.manage`). */
    isConsignment: z.boolean().default(false),
    /** D-159 (Q-SRM2): the consignment agreement's shrinkage terms (needs `consignment.manage`). */
    consignmentShrinkageBearer: z.enum(CONSIGNMENT_SHRINKAGE_BEARERS).default("store"),
    /** The supplier's share when `shared`, basis points (1–9 999). */
    consignmentSupplierShareBp: z.int().min(0).max(10_000).default(0),
    /** What is owed to the supplier when it is set up (negative: the supplier owes us). */
    openingBalancePaisa: paisaSchema.default(paisa(0)),
    /** Business date of the opening balance (default today). */
    openingBalanceDate: businessDateSchema.optional(),
    accounts: z.array(supplierAccountInputSchema).max(10).default([]),
  })
  .refine((body) => body.accounts.filter((account) => account.isDefault).length <= 1, {
    error: "Only one account can be the default",
    path: ["accounts"],
  })
  .refine(
    (body) =>
      body.consignmentShrinkageBearer !== "shared" ||
      (body.consignmentSupplierShareBp > 0 && body.consignmentSupplierShareBp < 10_000),
    {
      error: "Give the supplier's share (between 0 and 100 %)",
      path: ["consignmentSupplierShareBp"],
    },
  );
export type CreateSupplierBody = z.input<typeof createSupplierBodySchema>;

export const updateSupplierBodySchema = z
  .strictObject({
    name: textSchema(160).optional(),
    legalName: nullableTextSchema(200).optional(),
    contactPerson: nullableTextSchema(120).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    address: nullableTextSchema(500).optional(),
    bin: binSchema.nullable().optional(),
    tin: tinSchema.nullable().optional(),
    tradeLicenceNo: nullableTextSchema(60).optional(),
    psrValidUntil: businessDateSchema.nullable().optional(),
    tradeLicenceExpiresOn: businessDateSchema.nullable().optional(),
    bfsaRegNo: nullableTextSchema(60).optional(),
    bfsaExpiresOn: businessDateSchema.nullable().optional(),
    bstiLicenceNo: nullableTextSchema(60).optional(),
    bstiExpiresOn: businessDateSchema.nullable().optional(),
    drugLicenceNo: nullableTextSchema(60).optional(),
    drugLicenceExpiresOn: businessDateSchema.nullable().optional(),
    paymentTermsDays: z.int().min(0).max(365).optional(),
    notes: nullableTextSchema(2000).optional(),
    portalShowStock: z.boolean().optional(),
    portalShareForecast: z.boolean().optional(),
    /** SRM-09: needs `consignment.manage`; cannot be turned off while its goods are held. */
    isConsignment: z.boolean().optional(),
    /** D-159 (Q-SRM2): needs `consignment.manage`. */
    consignmentShrinkageBearer: z.enum(CONSIGNMENT_SHRINKAGE_BEARERS).optional(),
    consignmentSupplierShareBp: z.int().min(0).max(10_000).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateSupplierBody = z.input<typeof updateSupplierBodySchema>;

export const supplierAccountParamsSchema = z.strictObject({ id: idSchema, accountId: idSchema });

export const updateSupplierAccountBodySchema = z
  .strictObject({
    accountName: textSchema(120).optional(),
    branchName: textSchema(100).optional(),
    isDefault: z.literal(true).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const supplierListQuerySchema = listQuerySchema({
  sort: ["code", "name", "createdAt"],
  defaultSort: "name",
  filters: { status: activeFilterSchema },
});
export type SupplierListQuery = z.input<typeof supplierListQuerySchema>;

/** PUR-02: one supplier's terms for one SKU. The last cost is maintained by goods receipts. */
export const supplierProductBodySchema = z.strictObject({
  supplierSku: nullableTextSchema(40),
  /** The pack unit the supplier sells in (carton …). */
  packId: idSchema.nullable(),
  /** Minimum order in base milli-units (PUR-10). */
  minOrderMilli: positiveMilliQtySchema.nullable(),
  leadTimeDays: z.int().min(0).max(365).nullable(),
  isPreferred: z.boolean(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

export const supplierProductParamsSchema = z.strictObject({ id: idSchema, variantId: idSchema });

export const supplierProductListQuerySchema = listQuerySchema({
  sort: ["sku", "name"],
  defaultSort: "name",
  filters: { status: activeFilterSchema },
});

export const SUPPLIER_LEDGER_TYPES = [
  "opening",
  "purchase",
  "return",
  "payment",
  "advance",
  "adjustment",
  /** SRM-04/05: a debit note (rebate, claim, allowance) reduces what is owed. */
  "debit_note",
  /** SRM-09: a consignment settlement — what was sold of the supplier's goods is now owed. */
  "consignment",
  /** FIN-13: a month's rent billed by a landlord. */
  "rent",
  /** FIN-20: advance tax a supplier collected on its invoice (owed to it with the goods). */
  "advance_tax",
] as const;
export type SupplierLedgerType = (typeof SUPPLIER_LEDGER_TYPES)[number];

export const supplierLedgerQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// ---------------------------------------------------------------------------------------------
// Responses

export interface SupplierAccountDto {
  readonly id: string;
  readonly type: SupplierAccountType;
  /** Bank name, or the MFS provider. */
  readonly provider: string;
  readonly accountName: string;
  readonly accountNo: string;
  readonly branchName: string | null;
  readonly routingNo: string | null;
  readonly isDefault: boolean;
  readonly isActive: boolean;
}

export interface SupplierListItemDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly contactPerson: string | null;
  readonly phone: string | null;
  readonly paymentTermsDays: number;
  readonly isActive: boolean;
  /** SRM-09: supplies on consignment. Always set by the API. */
  readonly isConsignment?: boolean;
  /** What is owed to the supplier; only with `supplier_payment.view`. */
  readonly balancePaisa?: number;
  readonly updatedAt: string;
}

export interface SupplierDto extends SupplierListItemDto {
  /** D-159 (Q-SRM2): consignment shrinkage terms. Always set by the API. */
  readonly consignmentShrinkageBearer?: ConsignmentShrinkageBearer;
  readonly consignmentSupplierShareBp?: number;
  /** FIN-18: PSR cover. Always set by the API. */
  readonly psrValidUntil?: string | null;
  /** SUP-14. Always set by the API. */
  readonly tradeLicenceExpiresOn?: string | null;
  /** 7.X1: drug licence. Always set by the API. */
  readonly drugLicenceNo?: string | null;
  /** 7.X1. Always set by the API. */
  readonly drugLicenceExpiresOn?: string | null;
  /** SUP-14. Always set by the API. */
  readonly bfsaRegNo?: string | null;
  /** SUP-14. Always set by the API. */
  readonly bfsaExpiresOn?: string | null;
  /** SUP-14. Always set by the API. */
  readonly bstiLicenceNo?: string | null;
  /** SUP-14. Always set by the API. */
  readonly bstiExpiresOn?: string | null;
  readonly legalName: string | null;
  readonly email: string | null;
  readonly address: string | null;
  readonly bin: string | null;
  readonly tin: string | null;
  readonly tradeLicenceNo: string | null;
  readonly notes: string | null;
  readonly portalShowStock: boolean;
  /** SUP-18 (D-211). Always set by the API. */
  readonly portalShareForecast?: boolean;
  readonly accounts: readonly SupplierAccountDto[];
  readonly createdAt: string;
}

export interface SupplierProductDto {
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly productName: string;
  };
  readonly supplierSku: string | null;
  readonly pack: {
    readonly id: string;
    readonly unitCode: string;
    readonly factorMilli: number;
  } | null;
  readonly minOrderMilli: number | null;
  readonly leadTimeDays: number | null;
  readonly isPreferred: boolean;
  /** Only with `cost.view`. */
  readonly lastCostPaisa?: number | null;
  readonly lastCostAt: string | null;
  readonly updatedAt: string;
}

export interface SupplierLedgerEntryDto {
  readonly id: string;
  readonly businessDate: string;
  readonly type: SupplierLedgerType;
  readonly branch: { readonly id: string; readonly code: string } | null;
  readonly ref: {
    readonly type: string;
    readonly id: string;
    readonly number: string | null;
  } | null;
  /** Reduces what is owed (payments, returns). */
  readonly debitPaisa: number;
  /** Increases what is owed (purchases). */
  readonly creditPaisa: number;
  readonly balanceAfterPaisa: number;
  readonly note: string | null;
  readonly createdAt: string;
}

export interface SupplierLedgerDto {
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  /** Balance before the first entry of the range. */
  readonly openingBalancePaisa: number;
  readonly closingBalancePaisa: number;
  readonly entries: readonly SupplierLedgerEntryDto[];
}

// ---------------------------------------------------------------------------------------------
// The suppliers of one SKU (product page, order proposals)

/** `GET /supplier-products?variantId=`: every supplier that sells the SKU. */
export const variantSuppliersQuerySchema = z.strictObject({
  variantId: idSchema,
  status: activeFilterSchema,
});

/** One supplier's terms for a SKU, with the supplier; the preferred supplier comes first. */
export interface VariantSupplierDto extends SupplierProductDto {
  readonly supplier: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly isActive: boolean;
  };
}

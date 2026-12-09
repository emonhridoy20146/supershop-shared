/**
 * Franchise / investor stores (task 7.E19, FRN-01…05, D-220). An investor funds an outlet; the
 * business owns its stock and runs it. Each agreement ties one investor to one branch for a
 * period with a share of the store's gross profit. Store P&L stops at gross margin; rent,
 * electricity and maintenance are charged to the investor's account, which is an append-only
 * ledger (positive: the business owes the investor).
 */
import { z } from "zod";
import { divRoundHalfUp } from "../money";
import {
  createSupplierUserBodySchema,
  resetSupplierUserPasswordBodySchema,
  supplierUserParamsSchema,
  updateSupplierUserBodySchema,
  type CreateSupplierUserBody,
  type CreateSupplierUserResultDto,
  type SupplierUserDto,
  type UpdateSupplierUserBody,
} from "./supplier-portal";
import {
  basisPointsSchema,
  bdPhoneSchema,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positivePaisaSchema,
  textSchema,
} from "./common";
import type { CashAccountType } from "./accounting";
import { emailSchema } from "./credentials";

const MAX_CODE_LENGTH = 20;
const MAX_NAME_LENGTH = 120;
const MAX_REFERENCE_LENGTH = 80;
const MAX_NOTE_LENGTH = 1000;
const MAX_DESCRIPTION_LENGTH = 240;
const MAX_ADDRESS_LENGTH = 300;
const MAX_ID_NUMBER_LENGTH = 30;
const MAX_FILES = 10;
const BASIS_POINTS_FULL = 10_000;

const fileIdsSchema = z.array(idSchema).max(MAX_FILES);
/** The investor's code, e.g. "INV-007". */
const investorCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_CODE_LENGTH)
  .transform((value) => value.toUpperCase());

// Investors -----------------------------------------------------------------------------------

const investorFields = {
  name: textSchema(MAX_NAME_LENGTH),
  phone: bdPhoneSchema,
  email: emailSchema.nullable(),
  /** National ID or passport number. */
  nationalId: nullableTextSchema(MAX_ID_NUMBER_LENGTH),
  tin: nullableTextSchema(MAX_ID_NUMBER_LENGTH),
  address: nullableTextSchema(MAX_ADDRESS_LENGTH),
  /** Where settlements are paid. */
  bankName: nullableTextSchema(MAX_NAME_LENGTH),
  bankAccountName: nullableTextSchema(MAX_NAME_LENGTH),
  bankAccountNo: nullableTextSchema(MAX_ID_NUMBER_LENGTH),
  routingNo: nullableTextSchema(MAX_ID_NUMBER_LENGTH),
  note: nullableTextSchema(MAX_NOTE_LENGTH),
};

export const createInvestorBodySchema = z.strictObject({
  id: idSchema,
  code: investorCodeSchema,
  ...investorFields,
  email: investorFields.email.default(null),
  nationalId: investorFields.nationalId.default(null),
  tin: investorFields.tin.default(null),
  address: investorFields.address.default(null),
  bankName: investorFields.bankName.default(null),
  bankAccountName: investorFields.bankAccountName.default(null),
  bankAccountNo: investorFields.bankAccountNo.default(null),
  routingNo: investorFields.routingNo.default(null),
  note: investorFields.note.default(null),
});
export type CreateInvestorBody = z.output<typeof createInvestorBodySchema>;

export const updateInvestorBodySchema = z
  .strictObject({
    name: investorFields.name.optional(),
    phone: investorFields.phone.optional(),
    email: investorFields.email.optional(),
    nationalId: investorFields.nationalId.optional(),
    tin: investorFields.tin.optional(),
    address: investorFields.address.optional(),
    bankName: investorFields.bankName.optional(),
    bankAccountName: investorFields.bankAccountName.optional(),
    bankAccountNo: investorFields.bankAccountNo.optional(),
    routingNo: investorFields.routingNo.optional(),
    note: investorFields.note.optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"),
    "Change at least one field",
  );
export type UpdateInvestorBody = z.output<typeof updateInvestorBodySchema>;

export const investorListQuerySchema = listQuerySchema({
  sort: ["code", "name", "createdAt"],
  defaultSort: "code",
  filters: { isActive: z.enum(["true", "false"]).optional() },
});

export interface InvestorDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string;
  readonly email: string | null;
  readonly nationalId: string | null;
  readonly tin: string | null;
  readonly address: string | null;
  readonly bankName: string | null;
  readonly bankAccountName: string | null;
  readonly bankAccountNo: string | null;
  readonly routingNo: string | null;
  readonly note: string | null;
  readonly isActive: boolean;
  /** Agreements in force today. */
  readonly activeStores: number;
  /** The investor's account: positive, the business owes the investor; negative, the reverse. */
  readonly balancePaisa: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// Store agreements (FRN-01) -------------------------------------------------------------------

export const createInvestorStoreBodySchema = z
  .strictObject({
    id: idSchema,
    investorId: idSchema,
    branchId: idSchema,
    startsOn: businessDateSchema,
    /** Null: open-ended until ended. */
    endsOn: businessDateSchema.nullable().default(null),
    /** What the investor put into the outlet (fit-out, deposit, equipment). */
    investedPaisa: positivePaisaSchema,
    /** The investor's share of the store's gross profit. */
    profitShareBp: basisPointsSchema.min(1, { error: "The share must be more than zero" }),
    /** Charged to the investor's account each month while the agreement runs (FRN-04). */
    monthlyRentPaisa: positivePaisaSchema.nullable().default(null),
    agreementRef: textSchema(MAX_REFERENCE_LENGTH),
    note: nullableTextSchema(MAX_NOTE_LENGTH).default(null),
    fileIds: fileIdsSchema.default([]),
  })
  .refine((body) => body.endsOn === null || body.endsOn >= body.startsOn, {
    error: "The agreement cannot end before it starts",
    path: ["endsOn"],
  });
export type CreateInvestorStoreBody = z.output<typeof createInvestorStoreBodySchema>;

export const updateInvestorStoreBodySchema = z
  .strictObject({
    monthlyRentPaisa: positivePaisaSchema.nullable().optional(),
    note: nullableTextSchema(MAX_NOTE_LENGTH).optional(),
    fileIds: fileIdsSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"),
    "Change at least one field",
  );
export type UpdateInvestorStoreBody = z.output<typeof updateInvestorStoreBodySchema>;

export const endInvestorStoreBodySchema = z.strictObject({
  endsOn: businessDateSchema,
  note: textSchema(MAX_NOTE_LENGTH),
});
export type EndInvestorStoreBody = z.output<typeof endInvestorStoreBodySchema>;

export const investorStoreListQuerySchema = listQuerySchema({
  sort: ["startsOn", "branch"],
  defaultSort: "-startsOn",
  filters: {
    investorId: idSchema.optional(),
    branchId: idSchema.optional(),
    /** In force today. */
    current: z.enum(["true", "false"]).optional(),
  },
});

interface Named {
  readonly id: string;
  readonly name: string;
}

export interface InvestorStoreDto {
  readonly id: string;
  readonly investor: Named & { readonly code: string };
  readonly branch: Named & { readonly code: string };
  readonly startsOn: string;
  readonly endsOn: string | null;
  readonly current: boolean;
  readonly investedPaisa: number;
  readonly profitShareBp: number;
  readonly monthlyRentPaisa: number | null;
  readonly agreementRef: string;
  readonly note: string | null;
  readonly fileIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

// Store P&L to gross margin (FRN-02) ----------------------------------------------------------

export const investorStorePnlQuerySchema = z
  .strictObject({ from: businessDateSchema, to: businessDateSchema })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface StorePnlFiguresDto {
  /** Sales without VAT. */
  readonly salesPaisa: number;
  readonly returnsPaisa: number;
  readonly netSalesPaisa: number;
  readonly costOfSalesPaisa: number;
  /** Supplier rebates and allowances that lower the cost of sales. */
  readonly rebatesPaisa: number;
  readonly grossProfitPaisa: number;
  /** Gross profit ÷ net sales, basis points; null without sales. */
  readonly grossMarginBp: number | null;
  /** Rent, electricity, maintenance … charged to the investor in the period (FRN-04). */
  readonly chargesPaisa: number;
  /** The investor's share at the agreement's rate, before any loss carried forward. */
  readonly investorSharePaisa: number;
}

export interface InvestorStorePnlDto {
  readonly store: InvestorStoreDto;
  /** The asked range clipped to the agreement's dates. */
  readonly from: string;
  readonly to: string;
  readonly months: readonly (StorePnlFiguresDto & { readonly month: string })[];
  readonly totals: StorePnlFiguresDto;
}

/** The investor's share of a gross profit: none of a loss (losses carry forward, D-220). */
export function investorShareOf(grossProfitPaisa: number, shareBp: number): number {
  if (grossProfitPaisa <= 0) return 0;
  return Number(
    divRoundHalfUp(BigInt(grossProfitPaisa) * BigInt(shareBp), BigInt(BASIS_POINTS_FULL)),
  );
}

// Charges to the investor (FRN-04) ------------------------------------------------------------

export const INVESTOR_CHARGE_KINDS = ["rent", "electricity", "maintenance", "other"] as const;
export type InvestorChargeKind = (typeof INVESTOR_CHARGE_KINDS)[number];
export const INVESTOR_CHARGE_KIND_LABELS: Readonly<Record<InvestorChargeKind, string>> = {
  rent: "Rent",
  electricity: "Electricity",
  maintenance: "Maintenance",
  other: "Other",
};
/** `manual`: entered by staff; `monthly_rent`: the agreement's rent, by the job. */
export const INVESTOR_CHARGE_SOURCES = ["manual", "monthly_rent"] as const;
export type InvestorChargeSource = (typeof INVESTOR_CHARGE_SOURCES)[number];

export const createInvestorChargeBodySchema = z.strictObject({
  id: idSchema,
  investorStoreId: idSchema,
  kind: z.enum(INVESTOR_CHARGE_KINDS),
  chargedOn: businessDateSchema,
  amountPaisa: positivePaisaSchema,
  description: textSchema(MAX_DESCRIPTION_LENGTH),
  /** The business's own expense this recovers (the bill it paid), when there is one. */
  expenseId: idSchema.nullable().default(null),
  fileIds: fileIdsSchema.default([]),
});
export type CreateInvestorChargeBody = z.output<typeof createInvestorChargeBodySchema>;

export const voidInvestorChargeBodySchema = z.strictObject({
  reason: textSchema(MAX_NOTE_LENGTH),
});

export const investorChargeListQuerySchema = listQuerySchema({
  sort: ["chargedOn", "amountPaisa"],
  defaultSort: "-chargedOn",
  filters: {
    investorId: idSchema.optional(),
    investorStoreId: idSchema.optional(),
    kind: z.enum(INVESTOR_CHARGE_KINDS).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    voided: z.enum(["true", "false"]).optional(),
  },
});

export interface InvestorChargeDto {
  readonly id: string;
  readonly investorStore: {
    readonly id: string;
    readonly branch: Named;
    readonly investor: Named;
  };
  readonly kind: InvestorChargeKind;
  readonly source: InvestorChargeSource;
  readonly chargedOn: string;
  /** `YYYY-MM` of a monthly rent charge. */
  readonly period: string | null;
  readonly amountPaisa: number;
  readonly description: string;
  readonly expenseId: string | null;
  readonly fileIds: readonly string[];
  /** The settlement that took it into account (part 2), when settled. */
  readonly settlementId: string | null;
  readonly voidedAt: string | null;
  readonly voidReason: string | null;
  readonly createdBy: Named | null;
  readonly createdAt: string;
}

// The investor's account --------------------------------------------------------------------

export const INVESTOR_LEDGER_KINDS = [
  "charge",
  "charge_void",
  "profit_share",
  "payment",
  "receipt",
  "adjustment",
] as const;
export type InvestorLedgerKind = (typeof INVESTOR_LEDGER_KINDS)[number];
export const INVESTOR_LEDGER_KIND_LABELS: Readonly<Record<InvestorLedgerKind, string>> = {
  charge: "Charge",
  charge_void: "Charge cancelled",
  profit_share: "Profit share",
  payment: "Paid to investor",
  receipt: "Received from investor",
  adjustment: "Adjustment",
};

export const investorLedgerQuerySchema = z
  .strictObject({
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  })
  .refine(
    (query) => query.from === undefined || query.to === undefined || query.from <= query.to,
    ORDERED_RANGE_ERROR,
  );

export interface InvestorLedgerEntryDto {
  readonly id: string;
  readonly businessDate: string;
  readonly kind: InvestorLedgerKind;
  readonly branch: Named | null;
  readonly description: string;
  /** Positive: the business owes more; negative: less. */
  readonly amountPaisa: number;
  readonly balancePaisa: number;
  readonly refType: string;
  readonly refId: string;
}

export interface InvestorLedgerDto {
  readonly investor: Named & { readonly code: string };
  readonly from: string | null;
  readonly to: string | null;
  readonly openingPaisa: number;
  readonly entries: readonly InvestorLedgerEntryDto[];
  readonly closingPaisa: number;
}

// Settlements (FRN-03) ------------------------------------------------------------------------

/** `draft` → `approved` (share posted) → `paid` (net paid or received); drafts and unpaid ones may be cancelled. */
export const INVESTOR_SETTLEMENT_STATUSES = ["draft", "approved", "paid", "cancelled"] as const;
export type InvestorSettlementStatus = (typeof INVESTOR_SETTLEMENT_STATUSES)[number];
export const INVESTOR_SETTLEMENT_STATUS_LABELS: Readonly<Record<InvestorSettlementStatus, string>> =
  {
    draft: "Draft",
    approved: "Approved, to pay",
    paid: "Settled",
    cancelled: "Cancelled",
  };

/** Settlements are paid by bank, mobile wallet or from the safe — never from a till drawer. */
export const INVESTOR_PAYMENT_METHODS = ["bank", "mfs", "cash"] as const;
export type InvestorPaymentMethod = (typeof INVESTOR_PAYMENT_METHODS)[number];
export const INVESTOR_PAYMENT_METHOD_LABELS: Readonly<Record<InvestorPaymentMethod, string>> = {
  bank: "Bank transfer",
  mfs: "Mobile wallet",
  cash: "Cash from the safe",
};
export const INVESTOR_PAYMENT_ACCOUNT_TYPES: Readonly<
  Record<InvestorPaymentMethod, CashAccountType>
> = {
  bank: "bank",
  mfs: "mfs",
  cash: "safe",
};

export const createInvestorSettlementBodySchema = z.strictObject({
  id: idSchema,
  investorStoreId: idSchema,
  /** The period runs from the day after the last settlement (or the agreement's start). */
  periodTo: businessDateSchema,
  note: nullableTextSchema(MAX_NOTE_LENGTH).default(null),
});
export type CreateInvestorSettlementBody = z.output<typeof createInvestorSettlementBodySchema>;

export const approveInvestorSettlementBodySchema = z.strictObject({
  note: nullableTextSchema(MAX_NOTE_LENGTH).default(null),
});

export const cancelInvestorSettlementBodySchema = z.strictObject({
  reason: textSchema(MAX_NOTE_LENGTH),
});

export const payInvestorSettlementBodySchema = z.strictObject({
  id: idSchema,
  paidOn: businessDateSchema,
  method: z.enum(INVESTOR_PAYMENT_METHODS),
  cashAccountId: idSchema,
  reference: textSchema(MAX_REFERENCE_LENGTH),
  note: nullableTextSchema(MAX_NOTE_LENGTH).default(null),
});
export type PayInvestorSettlementBody = z.output<typeof payInvestorSettlementBodySchema>;

export const investorSettlementListQuerySchema = listQuerySchema({
  sort: ["periodTo", "createdAt"],
  defaultSort: "-periodTo",
  filters: {
    investorId: idSchema.optional(),
    investorStoreId: idSchema.optional(),
    status: z.enum(INVESTOR_SETTLEMENT_STATUSES).optional(),
  },
});

export interface InvestorSettlementPaymentDto {
  readonly id: string;
  /** `to_investor`: the business paid; `from_investor`: the investor paid the business. */
  readonly direction: "to_investor" | "from_investor";
  readonly paidOn: string;
  readonly method: InvestorPaymentMethod;
  readonly cashAccount: Named;
  readonly amountPaisa: number;
  readonly reference: string;
  readonly note: string | null;
  readonly paidBy: Named;
}

export interface InvestorSettlementDto {
  readonly id: string;
  readonly number: string;
  readonly investorStore: {
    readonly id: string;
    readonly investor: Named & { readonly code: string };
    readonly branch: Named;
  };
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly status: InvestorSettlementStatus;
  /** Gross margin of the period (figures fixed at approval). */
  readonly figures: Omit<StorePnlFiguresDto, "chargesPaisa" | "investorSharePaisa">;
  /**
   * Gross margin posted late into periods already settled (journal now − figures fixed then);
   * either sign, so nothing posted after a settlement is lost (D-221).
   */
  readonly priorAdjustmentPaisa: number;
  /** A loss of earlier periods set against this one (zero or negative). */
  readonly lossBroughtForwardPaisa: number;
  readonly profitForSharePaisa: number;
  readonly profitShareBp: number;
  readonly sharePaisa: number;
  /** A loss left to set against the next period (zero or negative). */
  readonly lossCarriedPaisa: number;
  readonly chargesPaisa: number;
  /** Share − charges: positive, paid to the investor; negative, the investor pays. */
  readonly netPaisa: number;
  readonly note: string | null;
  readonly createdBy: Named;
  readonly createdAt: string;
  readonly approvedBy: Named | null;
  readonly approvedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly payment: InvestorSettlementPaymentDto | null;
}

export interface InvestorSettlementDetailDto extends InvestorSettlementDto {
  /** The charges this settlement takes into account. */
  readonly charges: readonly InvestorChargeDto[];
}

// Investor portal (FRN-05) --------------------------------------------------------------------

/**
 * Staff (`investor.portal.manage`) give an investor portal sign-ins: the same shapes as a
 * supplier's portal users (AUTH-05), and like them each needs a mobile for the sign-in code.
 */
export const createInvestorUserBodySchema = createSupplierUserBodySchema;
export type CreateInvestorUserBody = CreateSupplierUserBody;
export const updateInvestorUserBodySchema = updateSupplierUserBodySchema;
export type UpdateInvestorUserBody = UpdateSupplierUserBody;
export const investorUserParamsSchema = supplierUserParamsSchema;
export const resetInvestorUserPasswordBodySchema = resetSupplierUserPasswordBodySchema;
export type InvestorUserDto = SupplierUserDto;
export type CreateInvestorUserResultDto = CreateSupplierUserResultDto;

/** The portal's home: the investor's own record and agreements, read under row-level security. */
export interface InvestorPortalOverviewDto {
  readonly investor: InvestorDto;
  readonly stores: readonly InvestorStoreDto[];
}

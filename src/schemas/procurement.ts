/**
 * Procurement and supplier collaboration (SRM-01…11, phase 6): the stored values of the phase-6
 * procurement tables. Request and response schemas come with tasks 6.6–6.9.
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { paisa, percentOf } from "../money";
import {
  activeFilterSchema,
  booleanQuerySchema,
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positiveMilliQtySchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, LineVariantDto, SupplierRefDto, UserRefDto } from "./purchasing";
import { binSchema } from "./org";

/** SRM-01 */
export const REQUISITION_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "ordered",
  "cancelled",
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

/** SRM-02 */
export const RFQ_STATUSES = ["draft", "sent", "closed", "awarded", "cancelled"] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];

/** SRM-03 */
export const SUPPLIER_TERM_TYPES = [
  "base_discount",
  "volume_rebate",
  "listing_fee",
  "promo_fund",
  "payment_discount",
  "display_fee",
] as const;
export type SupplierTermType = (typeof SUPPLIER_TERM_TYPES)[number];

/** SRM-05 */
export const SUPPLIER_CLAIM_TYPES = [
  "damage",
  "expiry",
  "short_supply",
  "price_difference",
  "other",
  /** PRC-19 (D-192): a supplier's or brand's share of promotions, raised from a funder claim. */
  "promotion_funding",
] as const;
/** The types staff raise by hand; promotion funding comes only from a funder claim. */
export const MANUAL_SUPPLIER_CLAIM_TYPES = [
  "damage",
  "expiry",
  "short_supply",
  "price_difference",
  "other",
] as const;
export type SupplierClaimType = (typeof SUPPLIER_CLAIM_TYPES)[number];
export const SUPPLIER_CLAIM_STATUSES = ["raised", "accepted", "rejected", "settled"] as const;
export type SupplierClaimStatus = (typeof SUPPLIER_CLAIM_STATUSES)[number];

/** SRM-07 */
export const ASN_STATUSES = ["submitted", "received", "cancelled"] as const;
export type AsnStatus = (typeof ASN_STATUSES)[number];

/** SRM-08: the supplier's answer to a purchase order. */
export const PO_SUPPLIER_RESPONSES = ["confirmed", "declined", "changes_proposed"] as const;
export type PoSupplierResponse = (typeof PO_SUPPLIER_RESPONSES)[number];

/** SRM-11 */
export const SUPPLIER_PRICE_LIST_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;
export type SupplierPriceListStatus = (typeof SUPPLIER_PRICE_LIST_STATUSES)[number];

/** SRM-09 */
export const STOCK_OWNERSHIPS = ["own", "consignment"] as const;
export type StockOwnership = (typeof STOCK_OWNERSHIPS)[number];

/** SRM-10 */
export const SUPPLIER_DOCUMENT_TYPES = [
  "trade_licence",
  "bin_certificate",
  "tin_certificate",
  "bsti_certificate",
  "agreement",
  "other",
  "bfsa_certificate",
  "psr_certificate",
] as const;
export type SupplierDocumentType = (typeof SUPPLIER_DOCUMENT_TYPES)[number];

// ---------------------------------------------------------------------------------------------
// Task 6.6: requisitions (SRM-01), RFQs and quotations (SRM-02), supplier price lists (SRM-11)

const uniqueBy = <T>(list: readonly T[], key: (item: T) => string) =>
  new Set(list.map(key)).size === list.length;

const requisitionLinesSchema = z
  .array(
    z.strictObject({
      variantId: idSchema,
      qtyMilli: positiveMilliQtySchema,
      note: nullableTextSchema(300).default(null),
    }),
  )
  .min(1)
  .max(500)
  .refine((lines) => uniqueBy(lines, (line) => line.variantId), {
    error: "A product is listed twice",
  });

/** SRM-01: what the acting branch needs to buy. */
export const createRequisitionBodySchema = z.strictObject({
  id: idSchema,
  neededBy: businessDateSchema.nullable().default(null),
  note: nullableTextSchema(1000).default(null),
  lines: requisitionLinesSchema,
});
export type CreateRequisitionBody = z.input<typeof createRequisitionBodySchema>;

export const updateRequisitionBodySchema = z
  .strictObject({
    neededBy: businessDateSchema.nullable().optional(),
    note: nullableTextSchema(1000).optional(),
    lines: requisitionLinesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateRequisitionBody = z.input<typeof updateRequisitionBodySchema>;

/** Every line needs an approved quantity (zero declines it). */
export const approveRequisitionBodySchema = z.strictObject({
  lines: z
    .array(z.strictObject({ itemId: idSchema, approvedMilli: nonNegativeMilliQtySchema }))
    .min(1)
    .max(500)
    .refine((lines) => uniqueBy(lines, (line) => line.itemId), { error: "A line is listed twice" }),
  note: nullableTextSchema(500).default(null),
});
export type ApproveRequisitionBody = z.input<typeof approveRequisitionBodySchema>;

/**
 * SRM-01: puts the approved, not yet ordered lines of these requisitions on draft purchase
 * orders — one per branch and supplier, quantities of a product added up. The supplier is the
 * product's preferred one unless chosen here; the cost is the supplier's current approved price
 * list, else its last cost, unless given here.
 */
export const consolidateRequisitionsBodySchema = z.strictObject({
  requisitionIds: z
    .array(idSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A requisition is listed twice" }),
  suppliers: z
    .array(z.strictObject({ variantId: idSchema, supplierId: idSchema }))
    .max(500)
    .refine((list) => uniqueBy(list, (entry) => entry.variantId), {
      error: "A product is listed twice",
    })
    .default([]),
  costs: z
    .array(
      z.strictObject({
        supplierId: idSchema,
        variantId: idSchema,
        costPaisa: nonNegativePaisaSchema,
      }),
    )
    .max(500)
    .refine((list) => uniqueBy(list, (entry) => `${entry.supplierId}:${entry.variantId}`), {
      error: "A product is listed twice for a supplier",
    })
    .default([]),
  expectedDate: businessDateSchema.nullable().default(null),
});
export type ConsolidateRequisitionsBody = z.input<typeof consolidateRequisitionsBodySchema>;

export const requisitionListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number", "neededBy"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(REQUISITION_STATUSES).optional(),
    /** Approved lines not yet on a purchase order. */
    toOrder: booleanQuerySchema.optional(),
  },
});
export type RequisitionListQuery = z.input<typeof requisitionListQuerySchema>;

export interface RequisitionLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly qtyMilli: number;
  readonly approvedMilli: number | null;
  readonly note: string | null;
  readonly purchaseOrder: { readonly id: string; readonly number: string | null } | null;
  /** The product's preferred supplier, to group the line on a purchase order. */
  readonly preferredSupplier: SupplierRefDto | null;
}

export interface RequisitionDto {
  readonly id: string;
  readonly number: string | null;
  readonly branch: BranchRefDto;
  readonly status: RequisitionStatus;
  readonly neededBy: string | null;
  readonly note: string | null;
  readonly lines: readonly RequisitionLineDto[];
  readonly requestedBy: UserRefDto;
  readonly submittedAt: string | null;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly decisionNote: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ConsolidationResultDto {
  /** Draft purchase orders created, one per branch and supplier. */
  readonly purchaseOrders: readonly {
    readonly id: string;
    readonly branch: BranchRefDto;
    readonly supplier: SupplierRefDto;
    readonly lineCount: number;
    readonly totalPaisa: number;
  }[];
  readonly requisitions: readonly RequisitionDto[];
}

const rfqLinesSchema = z
  .array(z.strictObject({ variantId: idSchema, qtyMilli: positiveMilliQtySchema }))
  .min(1)
  .max(200)
  .refine((lines) => uniqueBy(lines, (line) => line.variantId), {
    error: "A product is listed twice",
  });

const rfqSuppliersSchema = z
  .array(idSchema)
  .min(1)
  .max(30)
  .refine((ids) => new Set(ids).size === ids.length, { error: "A supplier is listed twice" });

/** SRM-02: a request for quotation to several suppliers. */
export const createRfqBodySchema = z.strictObject({
  id: idSchema,
  deadline: instantSchema.nullable().default(null),
  note: nullableTextSchema(1000).default(null),
  lines: rfqLinesSchema,
  supplierIds: rfqSuppliersSchema,
});
export type CreateRfqBody = z.input<typeof createRfqBodySchema>;

export const updateRfqBodySchema = z
  .strictObject({
    deadline: instantSchema.nullable().optional(),
    note: nullableTextSchema(1000).optional(),
    lines: rfqLinesSchema.optional(),
    supplierIds: rfqSuppliersSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateRfqBody = z.input<typeof updateRfqBodySchema>;

/** A supplier's quotation, as received; entering it again replaces it. */
export const quotationBodySchema = z.strictObject({
  supplierId: idSchema,
  validUntil: businessDateSchema.nullable().default(null),
  note: nullableTextSchema(1000).default(null),
  lines: z
    .array(
      z.strictObject({
        rfqItemId: idSchema,
        costPaisa: nonNegativePaisaSchema,
        leadDays: z.int().min(0).max(365).nullable().default(null),
      }),
    )
    .min(1)
    .max(200)
    .refine((lines) => uniqueBy(lines, (line) => line.rfqItemId), {
      error: "A line is quoted twice",
    }),
});
export type QuotationBody = z.input<typeof quotationBodySchema>;

/**
 * SRM-02: each line goes to one quoting supplier; `createOrders` puts the awarded lines on draft
 * purchase orders (one per supplier) at the quoted costs.
 */
export const awardRfqBodySchema = z.strictObject({
  lines: z
    .array(z.strictObject({ rfqItemId: idSchema, supplierId: idSchema }))
    .min(1)
    .max(200)
    .refine((lines) => uniqueBy(lines, (line) => line.rfqItemId), {
      error: "A line is awarded twice",
    }),
  createOrders: z.boolean().default(true),
  note: nullableTextSchema(500).default(null),
});
export type AwardRfqBody = z.input<typeof awardRfqBodySchema>;

export const rfqListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number", "deadline"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(RFQ_STATUSES).optional(),
    supplierId: idSchema.optional(),
  },
});
export type RfqListQuery = z.input<typeof rfqListQuerySchema>;

export interface RfqDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly status: RfqStatus;
  readonly deadline: string | null;
  readonly note: string | null;
  readonly lines: readonly {
    readonly id: string;
    readonly lineNo: number;
    readonly variant: LineVariantDto;
    readonly qtyMilli: number;
  }[];
  readonly suppliers: readonly (SupplierRefDto & {
    readonly invitedAt: string;
    /** When its quotation came in; null while awaited. */
    readonly quotedAt: string | null;
  })[];
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
  readonly awardedAt: string | null;
  readonly awardedBy: UserRefDto | null;
}

/** SRM-02: the quotes for each line side by side, cheapest first. */
export interface RfqComparisonDto {
  readonly rfqId: string;
  readonly lines: readonly {
    readonly rfqItemId: string;
    readonly variant: LineVariantDto;
    readonly qtyMilli: number;
    /** The cost paid last time (any supplier), for reference. */
    readonly lastCostPaisa: number | null;
    readonly quotes: readonly {
      readonly supplier: SupplierRefDto;
      readonly costPaisa: number;
      readonly lineTotalPaisa: number;
      readonly leadDays: number | null;
      readonly validUntil: string | null;
      readonly isLowest: boolean;
      readonly awarded: boolean;
    }[];
  }[];
  /** Per supplier: what it would cost to buy every line it quoted. */
  readonly supplierTotals: readonly {
    readonly supplier: SupplierRefDto;
    readonly linesQuoted: number;
    readonly totalPaisa: number;
  }[];
}

export interface AwardResultDto {
  readonly rfq: RfqDto;
  readonly purchaseOrders: ConsolidationResultDto["purchaseOrders"];
}

const priceListLinesSchema = z
  .array(z.strictObject({ variantId: idSchema, costPaisa: nonNegativePaisaSchema }))
  .min(1)
  .max(5000)
  .refine((lines) => uniqueBy(lines, (line) => line.variantId), {
    error: "A product is listed twice",
  });

/** SRM-11: a supplier's costs from a date; they apply once someone else approves them. */
export const createSupplierPriceListBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  effectiveFrom: businessDateSchema,
  note: nullableTextSchema(1000).default(null),
  /** The supplier's own price list document. */
  fileId: idSchema.nullable().default(null),
  lines: priceListLinesSchema,
});
export type CreateSupplierPriceListBody = z.input<typeof createSupplierPriceListBodySchema>;

export const updateSupplierPriceListBodySchema = z
  .strictObject({
    effectiveFrom: businessDateSchema.optional(),
    note: nullableTextSchema(1000).optional(),
    fileId: idSchema.nullable().optional(),
    lines: priceListLinesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateSupplierPriceListBody = z.input<typeof updateSupplierPriceListBodySchema>;

export const supplierPriceListListQuerySchema = listQuerySchema({
  sort: ["createdAt", "effectiveFrom"],
  defaultSort: "-createdAt",
  filters: {
    supplierId: idSchema.optional(),
    status: z.enum(SUPPLIER_PRICE_LIST_STATUSES).optional(),
  },
});
export type SupplierPriceListListQuery = z.input<typeof supplierPriceListListQuerySchema>;

export const currentSupplierCostsQuerySchema = z.strictObject({
  supplierId: idSchema,
  /** The day the costs apply to; today when left out. */
  on: businessDateSchema.optional(),
});

export interface SupplierPriceListLineDto {
  readonly variant: LineVariantDto;
  readonly costPaisa: number;
  /** The cost before this list (the previous approved list, else the last cost paid). */
  readonly previousCostPaisa: number | null;
  /** (new − previous) ÷ previous in basis points; null without a previous cost. */
  readonly changeBp: number | null;
}

export interface SupplierPriceListDto {
  readonly id: string;
  /** SUP-17: sent by the supplier from the portal. Always set by the API. */
  readonly proposedBySupplier?: boolean;
  readonly supplier: SupplierRefDto;
  readonly effectiveFrom: string;
  readonly status: SupplierPriceListStatus;
  readonly note: string | null;
  readonly file: { readonly id: string } | null;
  readonly lines: readonly SupplierPriceListLineDto[];
  /** Lines whose cost goes up, and down. */
  readonly increases: number;
  readonly decreases: number;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly decisionNote: string | null;
}

/** SRM-11: the cost to expect from a supplier on a day, per product. */
export interface SupplierCostDto {
  readonly variant: LineVariantDto;
  readonly costPaisa: number;
  /** `price_list`: an approved list in force; `last_cost`: what was paid last. */
  readonly source: "price_list" | "last_cost";
  readonly priceListId: string | null;
  readonly effectiveFrom: string | null;
}

// ---------------------------------------------------------------------------------------------
// Task 6.7: trade terms (SRM-03), rebate accrual and settlement (SRM-04), claims (SRM-05),
// debit notes

export const TERM_PERIODS = ["month", "quarter", "year"] as const;
export type TermPeriod = (typeof TERM_PERIODS)[number];
export const FEE_PERIODS = ["once", ...TERM_PERIODS] as const;
export type FeePeriod = (typeof FEE_PERIODS)[number];

const rateBpSchema = z.int().min(0).max(10_000);
const feeConfigSchema = z.strictObject({
  amountPaisa: positivePaisaSchema,
  period: z.enum(FEE_PERIODS),
});

/**
 * SRM-03: each term type's parameters. Volume rebate slabs: the rate of the highest slab reached
 * applies to the whole period's net purchases.
 */
export const supplierTermConfigSchemas = {
  base_discount: z.strictObject({ rateBp: rateBpSchema }),
  volume_rebate: z.strictObject({
    period: z.enum(TERM_PERIODS),
    slabs: z
      .array(z.strictObject({ fromPaisa: nonNegativePaisaSchema, rateBp: rateBpSchema }))
      .min(1)
      .max(10)
      .refine(
        (slabs) =>
          slabs.every(
            (slab, index) => index === 0 || slab.fromPaisa > (slabs[index - 1]?.fromPaisa ?? 0),
          ),
        {
          error: "Slabs go up in order",
        },
      ),
  }),
  listing_fee: feeConfigSchema,
  display_fee: feeConfigSchema,
  promo_fund: feeConfigSchema,
  payment_discount: z.strictObject({ rateBp: rateBpSchema, withinDays: z.int().min(1).max(365) }),
} as const satisfies Record<SupplierTermType, z.ZodType>;

export type SupplierTermConfig<T extends SupplierTermType = SupplierTermType> = z.output<
  (typeof supplierTermConfigSchemas)[T]
>;

/** Term types the system accrues (the others are agreed terms shown on orders and payments). */
export const ACCRUED_TERM_TYPES = [
  "volume_rebate",
  "listing_fee",
  "display_fee",
  "promo_fund",
] as const satisfies readonly SupplierTermType[];

const termShape = {
  name: textSchema(120),
  validFrom: businessDateSchema,
  validTo: businessDateSchema.nullable(),
};

export const createSupplierTermBodySchema = z
  .strictObject({
    id: idSchema,
    supplierId: idSchema,
    type: z.enum(SUPPLIER_TERM_TYPES),
    name: termShape.name,
    config: z.record(z.string(), z.unknown()),
    validFrom: termShape.validFrom,
    validTo: termShape.validTo.default(null),
  })
  .superRefine((body, ctx) => {
    const parsed = supplierTermConfigSchemas[body.type].safeParse(body.config);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: "custom", message: issue.message, path: ["config", ...issue.path] });
      }
    }
    if (body.validTo !== null && body.validTo < body.validFrom) {
      ctx.addIssue({ code: "custom", message: "Ends before it starts", path: ["validTo"] });
    }
  });
export type CreateSupplierTermBody = z.input<typeof createSupplierTermBodySchema>;

/** The type is fixed; a changed config is checked against it by the API. */
export const updateSupplierTermBodySchema = z
  .strictObject({
    name: termShape.name.optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    validTo: termShape.validTo.optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateSupplierTermBody = z.input<typeof updateSupplierTermBodySchema>;

export const supplierTermListQuerySchema = z.strictObject({
  supplierId: idSchema.optional(),
  type: z.enum(SUPPLIER_TERM_TYPES).optional(),
  status: activeFilterSchema,
});

export interface SupplierTermDto {
  readonly id: string;
  readonly supplier: SupplierRefDto;
  readonly type: SupplierTermType;
  readonly name: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly isActive: boolean;
  /** Rebates and fees accrue under it (SRM-04). */
  readonly accrues: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * SRM-04: accrues the rebates and fees earned over one calendar period (a month, quarter or
 * year) — for terms with that period, plus one-off fees whose start falls in it.
 */
export const accrueRebatesBodySchema = z
  .strictObject({
    periodFrom: businessDateSchema,
    periodTo: businessDateSchema,
    supplierId: idSchema.optional(),
  })
  .refine((body) => body.periodFrom <= body.periodTo, ORDERED_RANGE_ERROR);
export type AccrueRebatesBody = z.input<typeof accrueRebatesBodySchema>;

/** Settles (part of) an accrual against the supplier's account with a debit note. */
export const settleRebateBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: positivePaisaSchema.optional(),
  note: nullableTextSchema(300).default(null),
});

export const rebateListQuerySchema = listQuerySchema({
  sort: ["periodTo", "createdAt"],
  defaultSort: "-periodTo",
  filters: {
    supplierId: idSchema.optional(),
    /** Accruals not yet fully settled. */
    open: booleanQuerySchema.optional(),
  },
});

export interface RebateAccrualDto {
  readonly id: string;
  readonly supplier: SupplierRefDto;
  readonly term: { readonly id: string; readonly name: string; readonly type: SupplierTermType };
  readonly periodFrom: string;
  readonly periodTo: string;
  /** Net purchases of the period (volume rebates); 0 for fees. */
  readonly basisPaisa: number;
  readonly amountPaisa: number;
  readonly settledPaisa: number;
  readonly outstandingPaisa: number;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
}

export interface AccrualRunDto {
  readonly accrued: readonly RebateAccrualDto[];
  /** Terms already accrued for the period, or that earned nothing. */
  readonly skipped: number;
}

/** SRM-05: a claim against a supplier for the acting branch. */
export const createSupplierClaimBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  type: z.enum(MANUAL_SUPPLIER_CLAIM_TYPES),
  /** The document it is about, if any. */
  refType: z.enum(["goods_receipt", "purchase_return", "shipment"]).nullable().default(null),
  refId: idSchema.nullable().default(null),
  amountPaisa: positivePaisaSchema,
  description: textSchema(1000),
});
export type CreateSupplierClaimBody = z.input<typeof createSupplierClaimBodySchema>;

export const acceptClaimBodySchema = z.strictObject({
  acceptedPaisa: positivePaisaSchema,
  note: nullableTextSchema(500).default(null),
});

export const settleClaimBodySchema = z.strictObject({ debitNoteId: idSchema });

export const supplierClaimListQuerySchema = listQuerySchema({
  sort: ["raisedAt", "number"],
  defaultSort: "-raisedAt",
  filters: {
    branchId: idSchema.optional(),
    supplierId: idSchema.optional(),
    status: z.enum(SUPPLIER_CLAIM_STATUSES).optional(),
    type: z.enum(SUPPLIER_CLAIM_TYPES).optional(),
  },
});

export interface SupplierClaimDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly type: SupplierClaimType;
  readonly refType: string | null;
  readonly refId: string | null;
  readonly amountPaisa: number;
  readonly acceptedPaisa: number | null;
  readonly status: SupplierClaimStatus;
  readonly description: string;
  readonly raisedAt: string;
  readonly raisedBy: UserRefDto;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly settledAt: string | null;
  readonly settledBy: UserRefDto | null;
  readonly debitNote: { readonly id: string; readonly number: string } | null;
}

/** A debit note for an allowance not covered by a claim or a rebate (price difference, etc.). */
export const createDebitNoteBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  amountPaisa: positivePaisaSchema,
  reason: textSchema(500),
});
export type CreateDebitNoteBody = z.input<typeof createDebitNoteBodySchema>;

export const debitNoteListQuerySchema = listQuerySchema({
  sort: ["businessDate", "number"],
  defaultSort: "-businessDate",
  filters: {
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface DebitNoteDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly reason: string;
  readonly amountPaisa: number;
  readonly claim: { readonly id: string; readonly number: string } | null;
  readonly rebateAccrualId: string | null;
  readonly businessDate: string;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
}

/**
 * SRM-04: which calendar period a range is exactly — a whole month, quarter or year — or null.
 * Accruals run per calendar period, so a rate or fee is never split across a partial one.
 */
export function calendarPeriodOf(from: string, to: string): TermPeriod | null {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  if (fd !== 1 || fy !== ty) return null;
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  if (td !== lastDay) return null;
  if (fm === tm) return "month";
  if (tm - fm === 2 && (fm - 1) % 3 === 0) return "quarter";
  if (fm === 1 && tm === 12) return "year";
  return null;
}

/**
 * SRM-04: a volume rebate for a period's net purchases — the rate of the highest slab reached,
 * on the whole amount, rounded half up to the paisa.
 */
export function volumeRebatePaisa(
  basisPaisa: number,
  slabs: readonly { readonly fromPaisa: number; readonly rateBp: number }[],
): number {
  if (basisPaisa <= 0) return 0;
  let rateBp = 0;
  for (const slab of slabs) if (basisPaisa >= slab.fromPaisa) rateBp = slab.rateBp;
  return percentOf(paisa(basisPaisa), rateBp);
}

// ---------------------------------------------------------------------------------------------
// Task 6.9: consignment stock and settlement (SRM-09)

/** Movement types that use up a consignment supplier's goods (net of sales returns). */
export const CONSIGNMENT_CONSUMING_MOVEMENTS = [
  "sale",
  "sale_return",
  "adjustment",
  "count",
  "repack_out",
  "destruction",
] as const;

export const consignmentStockQuerySchema = z.strictObject({
  supplierId: idSchema.optional(),
  branchId: idSchema.optional(),
});

/** What has been used up and not settled yet, up to a day (default today). */
export const consignmentPendingQuerySchema = z.strictObject({
  supplierId: idSchema,
  branchId: idSchema,
  through: businessDateSchema.optional(),
});

export const createConsignmentSettlementBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  branchId: idSchema,
  /** Last business day covered; default today. */
  periodTo: businessDateSchema.optional(),
  note: nullableTextSchema(500).default(null),
  /**
   * D-159 (Q-SRM2): the supplier's VAT invoice (Mushak-6.3) for what is settled. Its VAT is input
   * VAT when recoverable and the supplier has a BIN; otherwise part of the cost of sales.
   */
  mushak: z
    .strictObject({
      no: textSchema(40),
      date: businessDateSchema,
      vatPaisa: nonNegativePaisaSchema,
      /** The BIN printed on it; default the supplier's. */
      bin: binSchema.nullable().default(null),
    })
    .nullable()
    .default(null),
});
export type CreateConsignmentSettlementBody = z.input<typeof createConsignmentSettlementBodySchema>;

export const consignmentSettlementListQuerySchema = listQuerySchema({
  sort: ["periodTo", "number"],
  defaultSort: "-periodTo",
  filters: {
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/** A consignment supplier's goods held at a branch, per SKU, at the batches' costs. */
export interface ConsignmentStockRowDto {
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly variant: LineVariantDto;
  readonly onHandMilli: number;
  readonly valuePaisa: number;
}

export interface ConsignmentLineDto {
  readonly variant: LineVariantDto;
  /** Units used up, net of sales returns. */
  readonly soldMilli: number;
  /** Average unit cost over the batches used (amount ÷ units, rounded). */
  readonly costPaisa: number;
  readonly amountPaisa: number;
  /** D-159 (Q-SRM2): units lost (damage, counts, destruction), net. Always set by the API. */
  readonly lostMilli?: number;
  /** The value of losses the supplier bears (not billed). Always set by the API. */
  readonly supplierBornePaisa?: number;
}

/** SRM-09: the sale-triggered liability not yet settled. */
export interface ConsignmentPendingDto {
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  /** The day after the previous settlement, or null for the first one. */
  readonly periodFrom: string | null;
  readonly periodTo: string;
  readonly lines: readonly ConsignmentLineDto[];
  readonly amountPaisa: number;
}

export interface ConsignmentSettlementDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly amountPaisa: number;
  readonly note: string | null;
  readonly lines: readonly ConsignmentLineDto[];
  /** D-159 (Q-SRM2). Always set by the API. */
  readonly supplierBornePaisa?: number;
  readonly mushak?: {
    readonly no: string;
    readonly date: string;
    readonly bin: string | null;
    readonly vatPaisa: number;
    readonly vatClaimable: boolean;
  } | null;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
}

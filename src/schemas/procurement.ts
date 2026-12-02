/**
 * Procurement and supplier collaboration (SRM-01…11, phase 6): the stored values of the phase-6
 * procurement tables. Request and response schemas come with tasks 6.6–6.9.
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import {
  booleanQuerySchema,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
} from "./common";
import type { BranchRefDto, LineVariantDto, SupplierRefDto, UserRefDto } from "./purchasing";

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

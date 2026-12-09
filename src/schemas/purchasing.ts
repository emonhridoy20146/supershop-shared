/**
 * Purchasing documents (PUR-03, 05, 06, 07, 08, 09): purchase orders with approval, goods receipts
 * (GRN) and purchase returns. Cost fields in responses are present only for callers with
 * `cost.view` (docs/04-api-conventions.md §3); anyone allowed to create may still enter them.
 */
import { z } from "zod";
import { milliQty, paisa } from "../money";
import { binSchema, type FileRefDto } from "./org";
import {
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positiveMilliQtySchema,
  positivePaisaSchema,
  serialNoSchema,
  textSchema,
} from "./common";

export const PURCHASE_ORDER_STATUSES = [
  "draft",
  "approved",
  "partial",
  "received",
  "closed",
  "cancelled",
] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const GOODS_RECEIPT_STATUSES = ["draft", "posted"] as const;
export type GoodsReceiptStatus = (typeof GOODS_RECEIPT_STATUSES)[number];

export const PURCHASE_RETURN_STATUSES = ["draft", "posted"] as const;
export type PurchaseReturnStatus = (typeof PURCHASE_RETURN_STATUSES)[number];

export const PURCHASE_RETURN_REASONS = [
  "damaged",
  "expired",
  "wrong_item",
  "excess",
  "quality",
  "other",
] as const;
export type PurchaseReturnReason = (typeof PURCHASE_RETURN_REASONS)[number];
export const PURCHASE_RETURN_REASON_LABELS: Readonly<Record<PurchaseReturnReason, string>> = {
  damaged: "Damaged",
  expired: "Expired or near expiry",
  wrong_item: "Wrong item delivered",
  excess: "Delivered in excess",
  quality: "Quality problem",
  other: "Other",
};

/**
 * A line's cost: the unit cost (per whole base unit) or the line total exactly as it stands on the
 * supplier's bill; give one. The total is authoritative so documents match the bill to the paisa.
 */
const lineCostShape = {
  costPaisa: nonNegativePaisaSchema.optional(),
  lineTotalPaisa: nonNegativePaisaSchema.optional(),
};
const ONE_COST = {
  error: "Give the unit cost or the line total",
  path: ["costPaisa"],
};
function hasOneCost(line: { costPaisa?: number | undefined; lineTotalPaisa?: number | undefined }) {
  return (line.costPaisa === undefined) !== (line.lineTotalPaisa === undefined);
}

function uniqueVariants(lines: readonly { variantId: string }[]) {
  return new Set(lines.map((line) => line.variantId)).size === lines.length;
}

// ---------------------------------------------------------------------------------------------
// Purchase orders (PUR-03)

export const purchaseOrderLineSchema = z
  .strictObject({
    variantId: idSchema,
    /** Base milli-units; a pack only records how it was ordered. */
    qtyMilli: positiveMilliQtySchema,
    ...lineCostShape,
    packId: idSchema.nullable().default(null),
    notes: nullableTextSchema(300).default(null),
  })
  .refine(hasOneCost, ONE_COST);

const poLinesSchema = z
  .array(purchaseOrderLineSchema)
  .min(1)
  .max(500)
  .refine(uniqueVariants, { error: "A product is listed twice; combine the lines" });

export const createPurchaseOrderBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  expectedDate: businessDateSchema.nullable().default(null),
  notes: nullableTextSchema(2000).default(null),
  lines: poLinesSchema,
});
export type CreatePurchaseOrderBody = z.input<typeof createPurchaseOrderBodySchema>;

export const updatePurchaseOrderBodySchema = z
  .strictObject({
    supplierId: idSchema.optional(),
    expectedDate: businessDateSchema.nullable().optional(),
    notes: nullableTextSchema(2000).optional(),
    lines: poLinesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const purchaseOrderListQuerySchema = listQuerySchema({
  sort: ["createdAt", "orderDate", "expectedDate", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(PURCHASE_ORDER_STATUSES).optional(),
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/** Lines that break the supplier's minimum order or pack size must be acknowledged (PUR-10). */
export const approvePurchaseOrderBodySchema = z.strictObject({
  acknowledgeWarnings: z.boolean().default(false),
});

export const shareLinkBodySchema = z.strictObject({
  /** How long the link works (default 14 days). */
  validDays: z.int().min(1).max(90).default(14),
});

export const shareTokenParamSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, { error: "Invalid link" }),
});

// ---------------------------------------------------------------------------------------------
// Goods receipts (PUR-05, 06, 08, 09)

export const goodsReceiptLineSchema = z
  .strictObject({
    variantId: idSchema,
    /** The PO line this receives against (receipts against a PO). */
    purchaseOrderItemId: idSchema.nullable().default(null),
    qtyMilli: positiveMilliQtySchema,
    /** Units the supplier added free of charge; they lower the average cost. */
    freeQtyMilli: nonNegativeMilliQtySchema.default(milliQty(0)),
    ...lineCostShape,
    /** VAT contained in the line total, from the supplier's Mushak-6.3. */
    vatPaisa: nonNegativePaisaSchema.default(paisa(0)),
    /** MRP printed on this batch (CAT-18). */
    mrpPaisa: positivePaisaSchema.nullable().default(null),
    batchNo: nullableTextSchema(40).default(null),
    expiryDate: businessDateSchema.nullable().default(null),
    manufactureDate: businessDateSchema.nullable().default(null),
  })
  .refine(hasOneCost, ONE_COST)
  .refine(
    (line) =>
      line.manufactureDate === null ||
      line.expiryDate === null ||
      line.manufactureDate <= line.expiryDate,
    { error: "The expiry date is before the manufacture date", path: ["expiryDate"] },
  );
export type GoodsReceiptLineInput = z.output<typeof goodsReceiptLineSchema>;

const grnLinesSchema = z.array(goodsReceiptLineSchema).min(1).max(500);

/**
 * The supplier's VAT invoice (Mushak-6.3) as structured data (PUR-11). Input VAT is reclaimable
 * only with its number and a valid supplier BIN; the printed BIN defaults to the supplier's.
 */
const mushakShape = {
  mushakNo: nullableTextSchema(40),
  mushakDate: businessDateSchema.nullable(),
  /** Total VAT the Mushak-6.3 states; must agree with the lines' VAT. */
  mushakVatPaisa: nonNegativePaisaSchema.nullable(),
  /** The supplier BIN printed on the Mushak-6.3. */
  mushakBin: binSchema.nullable(),
};

export const createGoodsReceiptBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  purchaseOrderId: idSchema.nullable().default(null),
  supplierInvoiceNo: nullableTextSchema(60).default(null),
  supplierInvoiceDate: businessDateSchema.nullable().default(null),
  mushakNo: mushakShape.mushakNo.default(null),
  mushakDate: mushakShape.mushakDate.default(null),
  mushakVatPaisa: mushakShape.mushakVatPaisa.default(null),
  mushakBin: mushakShape.mushakBin.default(null),
  /** Defaults to today (Asia/Dhaka). */
  businessDate: businessDateSchema.optional(),
  /** Where the goods are put; the branch's default sales-floor location when omitted. */
  locationId: idSchema.nullable().default(null),
  /** Bill-level discount and supplier charges, spread over the lines by value into cost. */
  discountPaisa: nonNegativePaisaSchema.default(paisa(0)),
  chargesPaisa: nonNegativePaisaSchema.default(paisa(0)),
  notes: nullableTextSchema(2000).default(null),
  lines: grnLinesSchema,
});
export type CreateGoodsReceiptBody = z.input<typeof createGoodsReceiptBodySchema>;

export const updateGoodsReceiptBodySchema = z
  .strictObject({
    supplierInvoiceNo: nullableTextSchema(60).optional(),
    supplierInvoiceDate: businessDateSchema.nullable().optional(),
    mushakNo: mushakShape.mushakNo.optional(),
    mushakDate: mushakShape.mushakDate.optional(),
    mushakVatPaisa: mushakShape.mushakVatPaisa.optional(),
    mushakBin: mushakShape.mushakBin.optional(),
    businessDate: businessDateSchema.optional(),
    locationId: idSchema.nullable().optional(),
    discountPaisa: nonNegativePaisaSchema.optional(),
    chargesPaisa: nonNegativePaisaSchema.optional(),
    notes: nullableTextSchema(2000).optional(),
    lines: grnLinesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const postGoodsReceiptBodySchema = z.strictObject({
  /** Cost-change and below-cost warnings must be acknowledged to post (PUR-06). */
  acknowledgeWarnings: z.boolean().default(false),
  /**
   * CAT-15 / WMS-11: the serials of serial-tracked lines, one per piece received (free pieces
   * included).
   */
  serials: z
    .array(
      z.strictObject({
        itemId: idSchema,
        serialNos: z.array(serialNoSchema).min(1).max(5000),
      }),
    )
    .max(500)
    .default([]),
});

/** D-159 (Q-SER1): posting a purchase return names the serials of the units sent back. */
export const postPurchaseReturnBodySchema = z.strictObject({
  serials: z
    .array(
      z.strictObject({
        itemId: idSchema,
        serialNos: z.array(serialNoSchema).min(1).max(5000),
      }),
    )
    .max(500)
    .default([]),
});

export const attachFileBodySchema = z.strictObject({ fileId: idSchema });
export const attachmentParamsSchema = z.strictObject({ id: idSchema, fileId: idSchema });

export const goodsReceiptListQuerySchema = listQuerySchema({
  sort: ["createdAt", "businessDate", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(GOODS_RECEIPT_STATUSES).optional(),
    supplierId: idSchema.optional(),
    purchaseOrderId: idSchema.optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// ---------------------------------------------------------------------------------------------
// Purchase returns (PUR-07)

export const purchaseReturnLineSchema = z
  .strictObject({
    variantId: idSchema,
    /** The receipt line the goods came in on; limits the quantity and gives the refund cost. */
    goodsReceiptItemId: idSchema.nullable().default(null),
    /** A specific batch (e.g. the expired one); otherwise FEFO, expired batches included. */
    batchId: idSchema.nullable().default(null),
    qtyMilli: positiveMilliQtySchema,
    /** What the supplier credits; defaults to the receipt line's (or the last) unit cost. */
    costPaisa: nonNegativePaisaSchema.optional(),
    lineTotalPaisa: nonNegativePaisaSchema.optional(),
  })
  .refine((line) => line.costPaisa === undefined || line.lineTotalPaisa === undefined, ONE_COST);
export type PurchaseReturnLineInput = z.output<typeof purchaseReturnLineSchema>;

const returnLinesSchema = z.array(purchaseReturnLineSchema).min(1).max(500);

export const createPurchaseReturnBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  goodsReceiptId: idSchema.nullable().default(null),
  reason: z.enum(PURCHASE_RETURN_REASONS),
  businessDate: businessDateSchema.optional(),
  /** Where the goods leave from (often the damaged location); default sales floor. */
  locationId: idSchema.nullable().default(null),
  notes: nullableTextSchema(2000).default(null),
  lines: returnLinesSchema,
});
export type CreatePurchaseReturnBody = z.input<typeof createPurchaseReturnBodySchema>;

export const updatePurchaseReturnBodySchema = z
  .strictObject({
    reason: z.enum(PURCHASE_RETURN_REASONS).optional(),
    businessDate: businessDateSchema.optional(),
    locationId: idSchema.nullable().optional(),
    notes: nullableTextSchema(2000).optional(),
    lines: returnLinesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const purchaseReturnListQuerySchema = listQuerySchema({
  sort: ["createdAt", "businessDate", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(PURCHASE_RETURN_STATUSES).optional(),
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const documentReasonBodySchema = z.strictObject({ reason: textSchema(500) });

// ---------------------------------------------------------------------------------------------
// Responses

export interface UserRefDto {
  readonly id: string;
  readonly name: string;
}

export interface BranchRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface SupplierRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface LineVariantDto {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly productName: string;
  readonly unitCode: string;
  readonly trackExpiry: boolean;
}

export interface PurchaseOrderLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly pack: {
    readonly id: string;
    readonly unitCode: string;
    readonly factorMilli: number;
  } | null;
  readonly qtyMilli: number;
  readonly receivedMilli: number;
  readonly costPaisa?: number;
  readonly lineTotalPaisa?: number;
  readonly notes: string | null;
}

export interface PurchaseOrderListItemDto {
  readonly id: string;
  /** Issued at approval; drafts have none (D-042). */
  readonly number: string | null;
  readonly status: PurchaseOrderStatus;
  readonly branch: BranchRefDto;
  readonly supplier: SupplierRefDto;
  readonly orderDate: string;
  readonly expectedDate: string | null;
  readonly lineCount: number;
  readonly totalPaisa?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type PurchaseOrderWarningKind = "below_min_order" | "not_whole_packs";

/** A line that breaks the supplier's terms (PUR-10), with the quantity the supplier accepts. */
export interface PurchaseOrderWarningDto {
  readonly lineNo: number;
  readonly variantId: string;
  readonly kind: PurchaseOrderWarningKind;
  readonly message: string;
  readonly qtyMilli: number;
  readonly suggestedQtyMilli: number;
  readonly minOrderMilli: number | null;
  readonly packMilli: number | null;
}

export interface PurchaseOrderDto extends PurchaseOrderListItemDto {
  readonly notes: string | null;
  readonly subtotalPaisa?: number;
  readonly lines: readonly PurchaseOrderLineDto[];
  readonly receipts: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly status: GoodsReceiptStatus;
    readonly businessDate: string;
  }[];
  readonly createdBy: UserRefDto | null;
  readonly approvedBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly cancelledBy: UserRefDto | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly closedBy: UserRefDto | null;
  readonly closedAt: string | null;
  readonly closeReason: string | null;
  readonly shareExpiresAt: string | null;
  /** Drafts only: lines that break the supplier's minimum order or pack size. */
  readonly warnings: readonly PurchaseOrderWarningDto[];
  /** SRM-08: the supplier's answer in the portal; null until it answers. Always set by the API. */
  readonly supplierResponse?: SupplierResponseDto | null;
}

/** SRM-08: how the supplier answered a purchase order. */
export interface SupplierResponseDto {
  readonly response: "confirmed" | "declined" | "changes_proposed";
  readonly note: string | null;
  /** With `changes_proposed`: the delivery date and the lines the supplier would change. */
  readonly proposal: {
    readonly expectedDate: string | null;
    readonly lines: readonly {
      readonly itemId: string;
      readonly lineNo: number;
      readonly qtyMilli: number | null;
      readonly costPaisa: number | null;
    }[];
  } | null;
  readonly respondedAt: string;
  readonly respondedBy: string;
}

/** `POST /purchase-orders/:id/share`: the link a supplier opens without signing in (PUR-03). */
export interface PurchaseOrderShareDto {
  /** Shown once and never stored; a new link replaces the old one. */
  readonly token: string;
  readonly path: string;
  readonly pdfPath: string;
  readonly expiresAt: string;
}

export type GoodsReceiptWarningKind =
  | "cost_change"
  | "price_below_cost"
  | "price_above_batch_mrp"
  /** PUR-08: the bill's unit cost differs from the purchase order line's (beyond rounding). */
  | "po_cost_mismatch"
  /** PUR-08: a receipt against a purchase order brings a product that is not on the order. */
  | "not_on_order"
  /** PUR-11: the Mushak-6.3 VAT total differs from the VAT of the lines. */
  | "mushak_vat_mismatch"
  /** PUR-11: the BIN printed on the Mushak-6.3 is not the supplier's BIN. */
  | "bin_mismatch"
  /** PUR-11: input VAT is reclaimed, but this bill lacks a Mushak-6.3 or a valid BIN: VAT stays in cost. */
  | "vat_not_claimable";

export interface GoodsReceiptWarningDto {
  readonly lineNo: number;
  readonly variantId: string;
  readonly kind: GoodsReceiptWarningKind;
  readonly message: string;
  /** The amounts behind the warning; only with `cost.view`. */
  readonly oldCostPaisa?: number;
  readonly newCostPaisa?: number;
  readonly changeBp?: number;
  readonly pricePaisa?: number;
  readonly mrpPaisa?: number;
  /** `po_cost_mismatch`: the order line's unit cost and the bill's. */
  readonly orderCostPaisa?: number;
  readonly billCostPaisa?: number;
  /** `mushak_vat_mismatch`: the stated and the summed VAT. */
  readonly mushakVatPaisa?: number;
  readonly linesVatPaisa?: number;
}

/** `valid`: a BIN is on record (format checked); `missing`; `mismatch`: Mushak BIN ≠ supplier's. */
export const SUPPLIER_BIN_STATUSES = ["valid", "missing", "mismatch"] as const;
export type SupplierBinStatus = (typeof SUPPLIER_BIN_STATUSES)[number];

export interface GoodsReceiptLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly purchaseOrderItemId: string | null;
  readonly qtyMilli: number;
  readonly freeQtyMilli: number;
  readonly returnedMilli: number;
  readonly costPaisa?: number;
  readonly lineTotalPaisa?: number;
  readonly vatPaisa?: number;
  /** What the line adds to stock value after the bill's discount and charges (when posted). */
  readonly netValuePaisa?: number | null;
  readonly mrpPaisa: number | null;
  readonly batchNo: string | null;
  readonly expiryDate: string | null;
  readonly manufactureDate: string | null;
  readonly batchId: string | null;
}

export interface GoodsReceiptListItemDto {
  readonly id: string;
  /** Issued when posted (D-042). */
  readonly number: string | null;
  readonly status: GoodsReceiptStatus;
  readonly branch: BranchRefDto;
  readonly supplier: SupplierRefDto;
  readonly purchaseOrder: { readonly id: string; readonly number: string | null } | null;
  readonly supplierInvoiceNo: string | null;
  readonly businessDate: string;
  readonly lineCount: number;
  readonly totalPaisa?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AttachmentDto extends FileRefDto {
  readonly name: string | null;
  readonly mime: string;
  readonly size: number;
}

export interface GoodsReceiptDto extends GoodsReceiptListItemDto {
  /** SRM-09: consignment goods (posted receipts); not a bill. Always set by the API. */
  readonly consignment?: boolean;
  readonly supplierInvoiceDate: string | null;
  readonly mushakNo: string | null;
  readonly mushakDate: string | null;
  readonly mushakVatPaisa?: number | null;
  readonly mushakBin: string | null;
  /** The BIN the receipt was booked under: the Mushak's, else the supplier's. */
  readonly supplierBin: string | null;
  readonly supplierBinStatus: SupplierBinStatus;
  /** Whether the lines' VAT is reclaimed (kept out of cost); fixed when posted. */
  readonly vatClaimable: boolean;
  readonly location: { readonly id: string; readonly code: string; readonly name: string };
  readonly subtotalPaisa?: number;
  readonly discountPaisa?: number;
  readonly chargesPaisa?: number;
  readonly vatPaisa?: number;
  readonly notes: string | null;
  readonly lines: readonly GoodsReceiptLineDto[];
  /** Computed on read for drafts; must be acknowledged when posting. */
  readonly warnings: readonly GoodsReceiptWarningDto[];
  readonly attachments: readonly AttachmentDto[];
  readonly createdBy: UserRefDto | null;
  readonly postedBy: UserRefDto | null;
  readonly postedAt: string | null;
  /** PUR-12: the receiving rules in force at the receipt's branch (no `settings.view` needed). */
  readonly receivingRules: ReceivingRulesDto;
}

export interface ReceivingRulesDto {
  /** `purchasing.labelCheckRequired`: every line's label must be checked before posting. */
  readonly labelCheckRequired: boolean;
  /** `purchasing.labelNonCompliance`: what posting does with a failed label. */
  readonly onNonCompliance: "quarantine" | "block";
  /** `purchasing.minDaysToExpiry`: goods expiring sooner after receipt are short-dated. */
  readonly minDaysToExpiry: number;
}

export interface PurchaseReturnLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly goodsReceiptItemId: string | null;
  readonly batch: {
    readonly id: string;
    readonly batchNo: string | null;
    readonly expiryDate: string | null;
  } | null;
  readonly qtyMilli: number;
  readonly costPaisa?: number;
  readonly lineTotalPaisa?: number;
  /** Average cost at which the stock left (when posted). */
  readonly stockCostPaisa?: number | null;
}

export interface PurchaseReturnDto {
  readonly id: string;
  readonly number: string | null;
  readonly status: PurchaseReturnStatus;
  /** SRM-09: consignment goods sent back (posted returns). Always set by the API. */
  readonly consignment?: boolean;
  readonly branch: BranchRefDto;
  readonly supplier: SupplierRefDto;
  readonly goodsReceipt: { readonly id: string; readonly number: string | null } | null;
  readonly reason: PurchaseReturnReason;
  readonly businessDate: string;
  readonly location: { readonly id: string; readonly code: string; readonly name: string };
  readonly totalPaisa?: number;
  readonly notes: string | null;
  readonly lines: readonly PurchaseReturnLineDto[];
  readonly createdBy: UserRefDto | null;
  readonly postedBy: UserRefDto | null;
  readonly postedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

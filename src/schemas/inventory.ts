/**
 * Inventory (INV-01…06, 10, CAT-10): locations, stock levels and the stock card, internal moves,
 * branch transfers, adjustments with approval, stock counts, repacking and opening stock.
 * Stock only changes through the API's stock ledger service (docs/07-business-rules.md §7).
 */
import { z } from "zod";
import {
  activeFilterSchema,
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  listQuerySchema,
  milliQtySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positiveMilliQtySchema,
  positivePaisaSchema,
  serialNoSchema,
  textSchema,
} from "./common";
import type { FileRefDto } from "./org";
import type { BranchRefDto, LineVariantDto, UserRefDto } from "./purchasing";

/** `quarantine` (WMS-09) holds goods that failed or await a quality check; never sellable. */
export const LOCATION_TYPES = ["floor", "backroom", "damaged", "quarantine"] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];
export const LOCATION_TYPE_LABELS: Readonly<Record<LocationType, string>> = {
  floor: "Sales floor",
  backroom: "Backroom",
  damaged: "Damaged goods",
  quarantine: "Quarantine",
};

export const STOCK_MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "purchase_return",
  "sale",
  "sale_return",
  "transfer_out",
  "transfer_in",
  "adjustment",
  "count",
  "repack_out",
  "repack_in",
  "relocation",
  "destruction",
  "production_out",
  "production_in",
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];
export const STOCK_MOVEMENT_TYPE_LABELS: Readonly<Record<StockMovementType, string>> = {
  opening: "Opening stock",
  purchase: "Goods receipt",
  purchase_return: "Return to supplier",
  sale: "Sale",
  sale_return: "Sales return",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  adjustment: "Adjustment",
  count: "Stock count",
  repack_out: "Repacked (used)",
  repack_in: "Repacked (made)",
  relocation: "Moved between locations",
  destruction: "Destroyed",
  production_out: "Used in production",
  production_in: "Produced",
};

export const ADJUSTMENT_REASONS = [
  "damage",
  "theft",
  "expiry",
  "sample",
  "own_use",
  "found",
  "transit_loss",
  "other",
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];
export const ADJUSTMENT_REASON_LABELS: Readonly<Record<AdjustmentReason, string>> = {
  damage: "Damage",
  theft: "Theft",
  expiry: "Expired",
  sample: "Sample / tasting",
  own_use: "Own use",
  found: "Found",
  transit_loss: "Short on transfer receipt",
  other: "Other",
};

/** Losses take stock out, `found` brings it in, `other` may do either. */
export const ADJUSTMENT_REASON_DIRECTION: Readonly<
  Record<AdjustmentReason, "out" | "in" | "either">
> = {
  damage: "out",
  theft: "out",
  expiry: "out",
  sample: "out",
  own_use: "out",
  found: "in",
  transit_loss: "out",
  other: "either",
};

export function adjustmentDirectionIssue(
  reason: AdjustmentReason,
  qtyMilli: number,
): string | null {
  const direction = ADJUSTMENT_REASON_DIRECTION[reason];
  if (direction === "out" && qtyMilli > 0) return "This reason only takes stock out";
  if (direction === "in" && qtyMilli < 0) return "This reason only brings stock in";
  return null;
}

export const ADJUSTMENT_STATUSES = ["draft", "pending", "posted", "rejected"] as const;
export type AdjustmentStatus = (typeof ADJUSTMENT_STATUSES)[number];

export const TRANSFER_STATUSES = ["requested", "dispatched", "received", "cancelled"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const STOCK_COUNT_TYPES = ["full", "cycle"] as const;
export type StockCountType = (typeof STOCK_COUNT_TYPES)[number];
export const STOCK_COUNT_STATUSES = ["open", "review", "posted", "cancelled"] as const;
export type StockCountStatus = (typeof STOCK_COUNT_STATUSES)[number];
/** What posting does with lines nobody counted: leave them (`skip`) or count them as zero. */
export const UNCOUNTED_POLICIES = ["skip", "zero"] as const;
export type UncountedPolicy = (typeof UNCOUNTED_POLICIES)[number];

const uniqueBy = <T>(values: readonly T[], key: (value: T) => string) =>
  new Set(values.map(key)).size === values.length;

// ---------------------------------------------------------------------------------------------
// Locations (INV-02)

export const locationCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{0,11}$/, { error: "Use 1–12 letters, digits or dashes" });

export const createLocationBodySchema = z
  .strictObject({
    id: idSchema,
    code: locationCodeSchema,
    name: textSchema(60),
    type: z.enum(LOCATION_TYPES),
    /** Whether sales may take stock from it; defaults to yes for the floor only. */
    isSellable: z.boolean().optional(),
  })
  .refine((body) => !(body.type === "damaged" && body.isSellable === true), {
    error: "Damaged goods cannot be sold",
    path: ["isSellable"],
  })
  .refine((body) => !(body.type === "quarantine" && body.isSellable === true), {
    error: "Quarantined goods cannot be sold",
    path: ["isSellable"],
  });

export const updateLocationBodySchema = z
  .strictObject({
    name: textSchema(60).optional(),
    isSellable: z.boolean().optional(),
    /** Makes it the branch's default location for sales and receipts. */
    isDefault: z.literal(true).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const locationListQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  status: activeFilterSchema,
});

// ---------------------------------------------------------------------------------------------
// Stock levels, stock card, batches

export const stockListQuerySchema = listQuerySchema({
  sort: ["name", "sku", "onHand"],
  defaultSort: "name",
  filters: {
    /** Defaults to the acting branch (`X-Branch-Id`). */
    branchId: idSchema.optional(),
    locationId: idSchema.optional(),
    categoryId: idSchema.optional(),
    state: z.enum(["all", "in_stock", "out_of_stock", "negative", "below_reorder"]).default("all"),
  },
});
export type StockListQuery = z.input<typeof stockListQuerySchema>;

export const stockCardQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(50),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const branchQuerySchema = z.strictObject({ branchId: idSchema.optional() });

// ---------------------------------------------------------------------------------------------
// Moves between locations (INV-02)

const relocationLineSchema = z.strictObject({
  variantId: idSchema,
  batchId: idSchema.nullable().default(null),
  qtyMilli: positiveMilliQtySchema,
});

export const createRelocationBodySchema = z
  .strictObject({
    id: idSchema,
    fromLocationId: idSchema,
    toLocationId: idSchema,
    reason: textSchema(300),
    lines: z.array(relocationLineSchema).min(1).max(500),
  })
  .refine((body) => body.fromLocationId !== body.toLocationId, {
    error: "Choose two different locations",
    path: ["toLocationId"],
  });

// ---------------------------------------------------------------------------------------------
// Opening stock (INV-10)

export const openingStockLineSchema = z.strictObject({
  variantId: idSchema,
  locationId: idSchema.nullable().default(null),
  qtyMilli: positiveMilliQtySchema,
  unitCostPaisa: nonNegativePaisaSchema,
  batchNo: nullableTextSchema(40).default(null),
  expiryDate: businessDateSchema.nullable().default(null),
  mrpPaisa: positivePaisaSchema.nullable().default(null),
});
export type OpeningStockLine = z.output<typeof openingStockLineSchema>;

export const openingStockBodySchema = z.strictObject({
  id: idSchema,
  businessDate: businessDateSchema.optional(),
  lines: z.array(openingStockLineSchema).min(1).max(5000),
});

// ---------------------------------------------------------------------------------------------
// Transfers (INV-04): request → dispatch (in transit) → receive

export const createTransferBodySchema = z
  .strictObject({
    id: idSchema,
    fromBranchId: idSchema,
    toBranchId: idSchema,
    notes: nullableTextSchema(1000).default(null),
    lines: z
      .array(
        z.strictObject({
          variantId: idSchema,
          qtyMilli: positiveMilliQtySchema,
          /**
           * D-159 (Q-ORG13): between branches of different legal entities the transfer is a sale;
           * the unit price excluding VAT (default: the sender's average cost plus
           * `inventory.interCompanyMarkupBp`). Ignored within one entity.
           */
          unitPricePaisa: nonNegativePaisaSchema.nullable().optional(),
        }),
      )
      .min(1)
      .max(500)
      .refine((lines) => uniqueBy(lines, (line) => line.variantId), {
        error: "A product is listed twice",
      }),
  })
  .refine((body) => body.fromBranchId !== body.toBranchId, {
    error: "Choose two different branches",
    path: ["toBranchId"],
  });

export const dispatchTransferBodySchema = z.strictObject({
  fromLocationId: idSchema.nullable().default(null),
  /** VAT-10: printed on the Mushak-6.5 challan that travels with the goods. */
  vehicleNo: textSchema(30).nullable().optional(),
  carrierName: textSchema(100).nullable().optional(),
  lines: z
    .array(
      z.strictObject({
        itemId: idSchema,
        /** What actually leaves; zero sends nothing for this line. */
        qtyMilli: nonNegativeMilliQtySchema,
        /** A specific batch; otherwise first-expiry-first-out. */
        batchId: idSchema.nullable().default(null),
        /** D-159 (Q-SER1): one serial per piece of a serial-tracked product. */
        serialNos: z.array(serialNoSchema).max(5000).default([]),
        /** D-159 (Q-ORG13): an inter-company sale's unit price excluding VAT, if changed. */
        unitPricePaisa: nonNegativePaisaSchema.nullable().optional(),
      }),
    )
    .min(1)
    .max(500)
    .refine((lines) => uniqueBy(lines, (line) => line.itemId), {
      error: "A line is listed twice",
    }),
});

/** D-159 (Q-ORG13): the buying entity pays the selling entity for an inter-company sale. */
export const settleIntercompanyBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: positivePaisaSchema,
  /** The buying branch's safe, bank or wallet account. */
  fromCashAccountId: idSchema,
  /** The selling branch's safe, bank or wallet account. */
  toCashAccountId: idSchema,
  reference: nullableTextSchema(100).default(null),
});

export const receiveTransferBodySchema = z.strictObject({
  toLocationId: idSchema.nullable().default(null),
  lines: z
    .array(
      z.strictObject({
        itemId: idSchema,
        receivedMilli: nonNegativeMilliQtySchema,
        /**
         * D-159 (Q-SER1): when less of a serial-tracked product arrives than was sent, the serials
         * that arrived (the others are written off as lost in transit).
         */
        serialNos: z.array(serialNoSchema).max(5000).default([]),
      }),
    )
    .min(1)
    .max(500)
    .refine((lines) => uniqueBy(lines, (line) => line.itemId), {
      error: "A line is listed twice",
    }),
  note: nullableTextSchema(500).default(null),
});

export const transferListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(TRANSFER_STATUSES).optional(),
    /** `in`: to the branch; `out`: from it; needs `branchId` or the acting branch. */
    direction: z.enum(["in", "out", "all"]).default("all"),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// ---------------------------------------------------------------------------------------------
// Adjustments (INV-05)

export const adjustmentLineSchema = z.strictObject({
  variantId: idSchema,
  locationId: idSchema.nullable().default(null),
  batchId: idSchema.nullable().default(null),
  /** Negative takes stock out, positive brings it in. */
  qtyMilli: milliQtySchema.refine((qty) => qty !== 0, { error: "Quantity cannot be zero" }),
  note: nullableTextSchema(300).default(null),
  /**
   * D-159 (Q-SER1): one serial per piece of a serial-tracked product — the units written off, or
   * the units found.
   */
  serialNos: z.array(serialNoSchema).max(5000).default([]),
});
export type AdjustmentLineInput = z.output<typeof adjustmentLineSchema>;

function directionIssues(
  reason: AdjustmentReason,
  lines: readonly { qtyMilli: number }[],
  ctx: z.RefinementCtx,
): void {
  lines.forEach((line, index) => {
    const issue = adjustmentDirectionIssue(reason, line.qtyMilli);
    if (issue) ctx.addIssue({ code: "custom", message: issue, path: ["lines", index, "qtyMilli"] });
  });
}

export const createAdjustmentBodySchema = z
  .strictObject({
    id: idSchema,
    reason: z.enum(ADJUSTMENT_REASONS),
    notes: nullableTextSchema(2000).default(null),
    /** A photo or report as evidence (`document_attachment` upload). */
    attachmentFileId: idSchema.nullable().default(null),
    lines: z.array(adjustmentLineSchema).min(1).max(500),
  })
  .superRefine((body, ctx) => directionIssues(body.reason, body.lines, ctx));
export type CreateAdjustmentBody = z.input<typeof createAdjustmentBodySchema>;

export const updateAdjustmentBodySchema = z
  .strictObject({
    reason: z.enum(ADJUSTMENT_REASONS).optional(),
    notes: nullableTextSchema(2000).optional(),
    attachmentFileId: idSchema.nullable().optional(),
    lines: z.array(adjustmentLineSchema).min(1).max(500).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  })
  .superRefine((body, ctx) => {
    if (body.reason && body.lines) directionIssues(body.reason, body.lines, ctx);
  });

export const approvalNoteBodySchema = z.strictObject({
  note: nullableTextSchema(500).default(null),
});

export const adjustmentListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(ADJUSTMENT_STATUSES).optional(),
    reason: z.enum(ADJUSTMENT_REASONS).optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// ---------------------------------------------------------------------------------------------
// Stock counts (INV-06)

export const createStockCountBodySchema = z
  .strictObject({
    id: idSchema,
    type: z.enum(STOCK_COUNT_TYPES),
    /** One location per count sheet; the default sales floor when omitted. */
    locationId: idSchema.nullable().default(null),
    /** Cycle counts take categories (with their sub-categories) and/or single SKUs. */
    categoryIds: z.array(idSchema).max(100).default([]),
    variantIds: z.array(idSchema).max(2000).default([]),
    notes: nullableTextSchema(1000).default(null),
  })
  .refine(
    (body) =>
      body.type === "full"
        ? body.categoryIds.length === 0 && body.variantIds.length === 0
        : body.categoryIds.length > 0 || body.variantIds.length > 0,
    {
      error: "A cycle count needs categories or products; a full count takes neither",
      path: ["categoryIds"],
    },
  );
export type CreateStockCountBody = z.input<typeof createStockCountBodySchema>;

export const stockCountLinesBodySchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        variantId: idSchema,
        batchId: idSchema.nullable().default(null),
        /** The quantity found (replaces an earlier count of the same line). */
        countedMilli: nonNegativeMilliQtySchema,
      }),
    )
    .min(1)
    .max(1000),
});

/** One scan on the mobile count sheet: adds the barcode's quantity to the counted amount. */
export const stockCountScanBodySchema = z.strictObject({
  code: z.string().trim().min(1).max(40),
  /** Units counted with this scan; defaults to the barcode's pack quantity. */
  qtyMilli: positiveMilliQtySchema.optional(),
  batchId: idSchema.nullable().default(null),
});

export const postStockCountBodySchema = z.strictObject({
  uncounted: z.enum(UNCOUNTED_POLICIES).default("skip"),
});

export const stockCountLinesQuerySchema = z.strictObject({
  filter: z.enum(["all", "uncounted", "counted", "variance"]).default("all"),
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value ? value : undefined)),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const stockCountListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(STOCK_COUNT_STATUSES).optional(),
    branchId: idSchema.optional(),
  },
});

// ---------------------------------------------------------------------------------------------
// Repacking (CAT-10)

export const createRepackBodySchema = z
  .strictObject({
    id: idSchema,
    locationId: idSchema.nullable().default(null),
    input: z.strictObject({
      variantId: idSchema,
      batchId: idSchema.nullable().default(null),
      qtyMilli: positiveMilliQtySchema,
    }),
    outputs: z
      .array(
        z.strictObject({
          variantId: idSchema,
          qtyMilli: positiveMilliQtySchema,
          /** Input used per whole output unit, in the input's milli-units (1 kg pack = 1000). */
          contentMilli: positiveMilliQtySchema,
          batchNo: nullableTextSchema(40).default(null),
          expiryDate: businessDateSchema.nullable().default(null),
          /** MRP printed on the new packs (CAT-18, CAT-25); the SKU's MRP when empty. */
          mrpPaisa: positivePaisaSchema.nullable().default(null),
          /**
           * Net quantity printed on each pack in a measure unit (kg, g, l, ml). Needed when the
           * input is counted in pieces (a 5 kg bag sold per bag); otherwise the label prints the
           * content in the input's unit (CAT-25).
           */
          labelNet: z
            .strictObject({ qtyMilli: positiveMilliQtySchema, unitId: idSchema })
            .nullable()
            .default(null),
        }),
      )
      .min(1)
      .max(20),
    notes: nullableTextSchema(1000).default(null),
  })
  .refine((body) => body.outputs.every((output) => output.variantId !== body.input.variantId), {
    error: "The output must be a different SKU from the input",
    path: ["outputs"],
  })
  .refine((body) => uniqueBy(body.outputs, (output) => output.variantId), {
    error: "An output SKU is listed twice",
    path: ["outputs"],
  });
export type CreateRepackBody = z.input<typeof createRepackBodySchema>;

export const repackListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: { branchId: idSchema.optional(), ...dateRangeQueryShape },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// ---------------------------------------------------------------------------------------------
// Responses

export interface LocationDto {
  readonly id: string;
  readonly branchId: string;
  readonly code: string;
  readonly name: string;
  readonly type: LocationType;
  readonly isSellable: boolean;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LocationRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface BatchRefDto {
  readonly id: string;
  readonly batchNo: string | null;
  readonly expiryDate: string | null;
}

export interface StockItemDto {
  readonly variant: LineVariantDto;
  readonly branchId: string;
  readonly onHandMilli: number;
  /** In sellable locations only. */
  readonly sellableMilli: number;
  readonly locations: readonly { readonly location: LocationRefDto; readonly qtyMilli: number }[];
  readonly minQtyMilli: number | null;
  readonly maxQtyMilli: number | null;
  readonly reorderQtyMilli: number | null;
  /** Only with `cost.view`. */
  readonly avgCostPaisa?: number;
  readonly valuePaisa?: number;
}

export interface BatchDto extends BatchRefDto {
  readonly mrpPaisa: number | null;
  readonly costPaisa?: number;
  readonly receivedAt: string;
  readonly source: string;
  readonly onHandMilli: number;
  readonly expired: boolean;
}

export interface VariantStockDto {
  readonly variant: LineVariantDto;
  readonly branch: BranchRefDto;
  readonly onHandMilli: number;
  readonly locations: readonly { readonly location: LocationRefDto; readonly qtyMilli: number }[];
  readonly batches: readonly BatchDto[];
  readonly avgCostPaisa?: number;
  readonly lastCostPaisa?: number | null;
  readonly valuePaisa?: number;
}

export interface StockMovementDto {
  readonly id: string;
  readonly createdAt: string;
  readonly businessDate: string;
  readonly type: StockMovementType;
  readonly location: LocationRefDto;
  readonly batch: BatchRefDto | null;
  readonly qtyMilli: number;
  /** Branch stock of the variant after this movement. */
  readonly balanceMilli: number;
  readonly unitCostPaisa?: number;
  readonly valuePaisa?: number;
  readonly ref: { readonly type: string; readonly id: string; readonly number: string | null };
  readonly createdBy: UserRefDto | null;
  readonly note: string | null;
  readonly wentNegative: boolean;
}

export interface StockCardDto {
  readonly variant: LineVariantDto;
  readonly branch: BranchRefDto;
  /** Branch stock before the first movement of the range. */
  readonly openingMilli: number;
  readonly closingMilli: number;
  readonly movements: readonly StockMovementDto[];
}

export interface RelocationDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly from: LocationRefDto;
  readonly to: LocationRefDto;
  readonly reason: string;
  readonly businessDate: string;
  readonly lines: readonly {
    readonly variant: LineVariantDto;
    readonly batch: BatchRefDto | null;
    readonly qtyMilli: number;
  }[];
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

export interface TransferLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly requestedMilli: number;
  readonly dispatchedMilli: number | null;
  readonly receivedMilli: number | null;
  readonly shortageMilli: number;
  readonly unitCostPaisa?: number | null;
  readonly batches: readonly { readonly batch: BatchRefDto | null; readonly qtyMilli: number }[];
  /** D-159 (Q-ORG13), inter-company sales only: price excluding VAT, VAT rate and amounts. */
  readonly unitPricePaisa?: number | null;
  readonly vatRateBp?: number | null;
  readonly netPaisa?: number | null;
  readonly vatPaisa?: number | null;
}

/** D-159 (Q-ORG13): a legal entity on an inter-company sale. */
export interface IntercompanyPartyDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly bin: string | null;
  readonly vatRegistered: boolean;
}

export interface IntercompanySettlementDto {
  readonly id: string;
  readonly amountPaisa: number;
  readonly businessDate: string;
  readonly reference: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

/** D-159 (Q-ORG13): the sale side of a transfer between branches of different legal entities. */
export interface IntercompanySaleDto {
  readonly seller: IntercompanyPartyDto;
  readonly buyer: IntercompanyPartyDto;
  /** The seller's Mushak-6.3 number, issued at dispatch. */
  readonly invoiceNo: string | null;
  readonly invoiceDate: string | null;
  readonly taxablePaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
  /** Whether the buyer claims the VAT as input VAT. */
  readonly vatClaimable: boolean;
  readonly settledPaisa: number;
  readonly outstandingPaisa: number;
  readonly settlements: readonly IntercompanySettlementDto[];
}

export interface TransferDto {
  readonly id: string;
  readonly number: string;
  readonly status: TransferStatus;
  readonly fromBranch: BranchRefDto;
  readonly toBranch: BranchRefDto;
  readonly notes: string | null;
  readonly lines: readonly TransferLineDto[];
  /** Value in transit or moved, at the sender's average cost; only with `cost.view`. */
  readonly valuePaisa?: number | null;
  readonly shortageAdjustment: {
    readonly id: string;
    readonly number: string | null;
    readonly status: AdjustmentStatus;
  } | null;
  readonly requestedBy: UserRefDto | null;
  readonly requestedAt: string;
  readonly dispatchedBy: UserRefDto | null;
  readonly dispatchedAt: string | null;
  readonly receivedBy: UserRefDto | null;
  readonly receivedAt: string | null;
  readonly cancelledBy: UserRefDto | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  /** VAT-10: the Mushak-6.5 challan number, issued at dispatch. Always set by the API. */
  readonly challanNo?: string | null;
  /** Always set by the API. */
  readonly vehicleNo?: string | null;
  /** Always set by the API. */
  readonly carrierName?: string | null;
  /** D-159 (Q-ORG13): set when the branches belong to different legal entities. Always set by the API. */
  readonly intercompany?: IntercompanySaleDto | null;
  readonly updatedAt: string;
}

/** VAT-10: one line of a Mushak-6.5 transfer challan. */
export interface TransferChallanLineDto {
  readonly lineNo: number;
  readonly sku: string;
  readonly description: string;
  readonly unit: string;
  readonly qtyMilli: number;
  /** At the sender's average cost. */
  readonly unitValuePaisa: number;
  readonly valuePaisa: number;
}

export interface ChallanPartyDto {
  readonly code: string;
  readonly name: string;
  readonly address: string | null;
  readonly bin: string | null;
}

/** VAT-10: the Mushak-6.5 central-registration transfer challan of a dispatched transfer. */
export interface TransferChallanDto {
  readonly transferId: string;
  readonly transferNumber: string;
  readonly challanNo: string;
  readonly business: { readonly name: string; readonly bin: string | null };
  readonly from: ChallanPartyDto;
  readonly to: ChallanPartyDto;
  readonly issuedAt: string;
  readonly vehicleNo: string | null;
  readonly carrierName: string | null;
  readonly lines: readonly TransferChallanLineDto[];
  readonly totalValuePaisa: number;
  readonly issuedBy: UserRefDto | null;
}

export interface AdjustmentLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly location: LocationRefDto;
  readonly batch: BatchRefDto | null;
  readonly qtyMilli: number;
  readonly unitCostPaisa?: number | null;
  readonly valuePaisa?: number | null;
  readonly note: string | null;
  /** D-159 (Q-SER1): the units of a serial-tracked line. Always set by the API. */
  readonly serialNos?: readonly string[];
}

export interface AdjustmentDto {
  readonly id: string;
  /** Issued when submitted (D-042). */
  readonly number: string | null;
  readonly status: AdjustmentStatus;
  readonly reason: AdjustmentReason;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly notes: string | null;
  readonly attachment: { readonly id: string; readonly url: string } | null;
  /** Absolute value at average cost; only with `cost.view`. */
  readonly valuePaisa?: number;
  readonly requiresApproval: boolean;
  readonly ref: {
    readonly type: string;
    readonly id: string;
    readonly number: string | null;
  } | null;
  readonly lines: readonly AdjustmentLineDto[];
  readonly createdBy: UserRefDto | null;
  readonly submittedBy: UserRefDto | null;
  readonly submittedAt: string | null;
  readonly approvedBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly approvalNote: string | null;
  readonly rejectedBy: UserRefDto | null;
  readonly rejectedAt: string | null;
  readonly rejectReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StockCountDto {
  readonly id: string;
  readonly number: string;
  readonly type: StockCountType;
  readonly status: StockCountStatus;
  readonly branch: BranchRefDto;
  readonly location: LocationRefDto;
  readonly scope: {
    readonly categoryIds: readonly string[];
    readonly variantIds: readonly string[];
  };
  readonly snapshotAt: string;
  readonly businessDate: string;
  readonly notes: string | null;
  readonly summary: {
    readonly lines: number;
    readonly counted: number;
    readonly uncounted: number;
    readonly varianceLines: number;
    /** Net value of the counted variances; only with `cost.view`. */
    readonly varianceValuePaisa?: number;
  };
  readonly uncountedPolicy: UncountedPolicy | null;
  readonly createdBy: UserRefDto | null;
  readonly reviewedBy: UserRefDto | null;
  readonly reviewedAt: string | null;
  readonly postedBy: UserRefDto | null;
  readonly postedAt: string | null;
  readonly cancelledBy: UserRefDto | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StockCountLineDto {
  readonly id: string;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  /** Stock at the snapshot. */
  readonly expectedMilli: number;
  readonly countedMilli: number | null;
  readonly varianceMilli: number | null;
  readonly varianceValuePaisa?: number | null;
  readonly countedBy: UserRefDto | null;
  readonly countedAt: string | null;
}

export interface RepackDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly location: LocationRefDto;
  readonly input: {
    readonly variant: LineVariantDto;
    readonly batch: BatchRefDto | null;
    readonly qtyMilli: number;
    readonly valuePaisa?: number;
  };
  readonly outputs: readonly {
    readonly variant: LineVariantDto;
    readonly qtyMilli: number;
    readonly contentMilli: number;
    /** Net quantity printed on each pack, when given in a measure unit (CAT-25). */
    readonly labelNet?: { readonly qtyMilli: number; readonly unitCode: string } | null;
    readonly batch: BatchRefDto | null;
    /** The MRP of the output batch, when one was printed. */
    readonly mrpPaisa: number | null;
    readonly unitCostPaisa?: number;
    readonly valuePaisa?: number;
  }[];
  readonly wastageMilli: number;
  readonly notes: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

/**
 * What a repack label must print (CAT-25): the product's registration, net quantity, MRP, pack and
 * expiry dates and the packer. The API refuses labels with anything missing or an expired
 * registration (`LABEL_INCOMPLETE`, `REGISTRATION_EXPIRED`).
 */
export interface RepackLabelDto {
  readonly lineNo: number;
  readonly sku: string;
  readonly productName: string;
  /** 7.X2 (D-162): Bangla name, printed as a raster image. Always set by the API. */
  readonly productNameBn?: string | null;
  readonly variantName: string;
  readonly barcode: string | null;
  /** Content of one pack, e.g. 1000 milli-units of kg. */
  readonly netQuantity: { readonly qtyMilli: number; readonly unitCode: string };
  readonly mrpPaisa: number;
  readonly packDate: string;
  readonly expiryDate: string;
  readonly batchNo: string | null;
  readonly registrationNo: string;
  readonly registrationValidUntil: string | null;
  readonly packer: { readonly name: string; readonly address: string };
  /** How many labels: one per pack. */
  readonly copies: number;
}

export interface StockIntegrityDto {
  readonly ok: boolean;
  readonly checkedLevels: number;
  /** Cached levels that differ from the sum of their movements (docs/03-database.md §3.1). */
  readonly mismatches: readonly {
    readonly variantId: string;
    readonly locationId: string;
    readonly batchId: string | null;
    readonly levelMilli: number;
    readonly movementsMilli: number;
  }[];
  readonly checkedAt: string;
}

/** What `POST /stock/opening` answers (INV-10); repeated with the same id, the same result. */
export interface OpeningStockDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly lineCount: number;
  /** Only with `cost.view`. */
  readonly valuePaisa?: number;
}

// ---------------------------------------------------------------------------------------------
// Destruction register (INV-12): expired and unsafe goods destroyed, witnessed and approved

export const DESTRUCTION_STATUSES = ["draft", "posted", "rejected"] as const;
export type DestructionStatus = (typeof DESTRUCTION_STATUSES)[number];

export const DESTRUCTION_REASONS = ["expired", "damaged", "recalled", "unsafe", "other"] as const;
export type DestructionReason = (typeof DESTRUCTION_REASONS)[number];
export const DESTRUCTION_REASON_LABELS: Readonly<Record<DestructionReason, string>> = {
  expired: "Expired",
  damaged: "Damaged beyond sale",
  recalled: "Recalled by the maker or an authority",
  unsafe: "Unsafe for consumption",
  other: "Other",
};

export const DESTRUCTION_METHODS = [
  "incineration",
  "burial",
  "chemical",
  "crushing",
  "authority",
  "other",
] as const;
export type DestructionMethod = (typeof DESTRUCTION_METHODS)[number];
export const DESTRUCTION_METHOD_LABELS: Readonly<Record<DestructionMethod, string>> = {
  incineration: "Incineration",
  burial: "Burial",
  chemical: "Chemical treatment",
  crushing: "Crushing / denaturing",
  authority: "Handed to the authority or a licensed contractor",
  other: "Other",
};

const destructionLineSchema = z.strictObject({
  variantId: idSchema,
  /** The batch destroyed; first-expiry-first-out (expired batches first) when omitted. */
  batchId: idSchema.nullable().default(null),
  qtyMilli: positiveMilliQtySchema,
  note: nullableTextSchema(300).default(null),
  /** D-159 (Q-SER1): one serial per piece of a serial-tracked product. */
  serialNos: z.array(serialNoSchema).max(5000).default([]),
});
export type DestructionLineInput = z.output<typeof destructionLineSchema>;

const destructionShape = {
  reason: z.enum(DESTRUCTION_REASONS),
  method: z.enum(DESTRUCTION_METHODS),
  methodNote: nullableTextSchema(300),
  /** When the goods were destroyed; today when omitted, never in the future. */
  destroyedOn: businessDateSchema,
  /** People who saw the goods destroyed (names, and their role or office). */
  witnesses: z.array(textSchema(120)).min(1, { error: "Name at least one witness" }).max(10),
  /** Certificate or reference of the authority or contractor, when there is one. */
  authorityRef: nullableTextSchema(120),
  /** Where the goods leave from; the branch's sales floor when empty (often `DMG`). */
  locationId: idSchema.nullable(),
  /** Photo or certificate (upload purpose `document_attachment`). */
  attachmentFileId: idSchema.nullable(),
  notes: nullableTextSchema(1000),
  lines: z.array(destructionLineSchema).min(1).max(500),
};

export const createDestructionBodySchema = z.strictObject({
  id: idSchema,
  reason: destructionShape.reason,
  method: destructionShape.method,
  methodNote: destructionShape.methodNote.default(null),
  destroyedOn: destructionShape.destroyedOn.optional(),
  witnesses: destructionShape.witnesses,
  authorityRef: destructionShape.authorityRef.default(null),
  locationId: destructionShape.locationId.default(null),
  attachmentFileId: destructionShape.attachmentFileId.default(null),
  notes: destructionShape.notes.default(null),
  lines: destructionShape.lines,
});
export type CreateDestructionBody = z.input<typeof createDestructionBodySchema>;

export const updateDestructionBodySchema = z
  .strictObject({
    reason: destructionShape.reason.optional(),
    method: destructionShape.method.optional(),
    methodNote: destructionShape.methodNote.optional(),
    destroyedOn: destructionShape.destroyedOn.optional(),
    witnesses: destructionShape.witnesses.optional(),
    authorityRef: destructionShape.authorityRef.optional(),
    locationId: destructionShape.locationId.optional(),
    attachmentFileId: destructionShape.attachmentFileId.optional(),
    notes: destructionShape.notes.optional(),
    lines: destructionShape.lines.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const destructionListQuerySchema = listQuerySchema({
  sort: ["createdAt", "destroyedOn", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(DESTRUCTION_STATUSES).optional(),
    reason: z.enum(DESTRUCTION_REASONS).optional(),
    branchId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface DestructionLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  readonly batch: BatchRefDto | null;
  readonly qtyMilli: number;
  readonly note: string | null;
  /** D-159 (Q-SER1): the units of a serial-tracked line. Always set by the API. */
  readonly serialNos?: readonly string[];
  /** Average cost at which the stock left (when posted); only with `cost.view`. */
  readonly unitCostPaisa?: number | null;
  readonly valuePaisa?: number | null;
}

export interface DestructionDto {
  readonly id: string;
  /** Issued when approved and posted (D-042). */
  readonly number: string | null;
  readonly status: DestructionStatus;
  readonly branch: BranchRefDto;
  readonly location: LocationRefDto;
  readonly reason: DestructionReason;
  readonly method: DestructionMethod;
  readonly methodNote: string | null;
  readonly destroyedOn: string;
  readonly witnesses: readonly string[];
  readonly authorityRef: string | null;
  readonly attachment: FileRefDto | null;
  readonly notes: string | null;
  readonly lines: readonly DestructionLineDto[];
  readonly valuePaisa?: number;
  /** The business date the stock left (the approval's). */
  readonly businessDate: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly approvedBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly approvalNote: string | null;
  readonly rejectedBy: UserRefDto | null;
  readonly rejectedAt: string | null;
  readonly rejectReason: string | null;
}

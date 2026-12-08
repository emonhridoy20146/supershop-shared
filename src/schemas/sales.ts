import type { FiscalStampDto } from "./fiscal";
import { z } from "zod";
import type { DrugClass } from "./pharmacy";
import type { PromotionFunderKind } from "./promotion-funders";
import { paisa, type Paisa } from "../money";
import { PAYMENT_METHODS, type PaymentMethod } from "../pricing/constants";
import type { ScaleBarcodeFormat } from "../barcode";
import type {
  CustomerDisplaySettingsDto,
  PaymentSettingsDto,
  ReceiptSettingsDto,
} from "../settings";
import type {
  CartCharge,
  DiscountKind,
  PriceSource,
  PricingItem,
  PricingPromotion,
  PricingRules,
} from "../pricing/types";
import { binSchema } from "./org";
import {
  bdMobileSchema,
  dateRangeQueryShape,
  idSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positiveMilliQtySchema,
  positivePaisaSchema,
  serialNoSchema,
  textSchema,
} from "./common";

/**
 * Shifts, cash, sales, returns, held carts and manager overrides (POS-01…18, docs/07 §5, §9,
 * §10). Stored values: add new ones, never rename one.
 */

export const SHIFT_STATUSES = ["open", "closed"] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** Cash movements of a shift (append-only). Signed amounts: money into the drawer is positive. */
export const CASH_MOVEMENT_TYPES = [
  "float",
  "sale",
  "refund",
  "cash_in",
  "cash_out",
  "drop",
  "collection",
  "cod",
  "void",
  // MKT-05/06 (D-169)
  "gift_card",
  "wallet_topup",
  "wallet_withdraw",
] as const;
export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number];
export const CASH_MOVEMENT_TYPE_LABELS: Readonly<Record<CashMovementType, string>> = {
  float: "Opening float",
  sale: "Cash sale",
  refund: "Cash refund",
  cash_in: "Cash in",
  cash_out: "Cash out",
  drop: "Drop to safe",
  collection: "Credit collection",
  cod: "Cash on delivery",
  void: "Voided sale",
  gift_card: "Gift card sold",
  wallet_topup: "Wallet top-up",
  wallet_withdraw: "Paid out of a wallet",
};

export const SALE_STATUSES = ["completed", "voided"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

/** Where the sale was rung up: online through the API, or uploaded later by a desktop terminal. */
export const SALE_ORIGINS = ["online", "offline"] as const;
export type SaleOrigin = (typeof SALE_ORIGINS)[number];

/** How the engine found a line's unit price (every `PriceSource` of the pricing engine). */
export const SALE_PRICE_SOURCES = [
  "base",
  "zone",
  "branch",
  "tier",
  "group",
  "price_list",
  "markdown",
  "override",
  "label",
  "mrp_cap",
] as const satisfies readonly PriceSource[];
export type SalePriceSource = (typeof SALE_PRICE_SOURCES)[number];

/** Where a line discount came from (`DiscountKind`). */
export const SALE_DISCOUNT_KINDS = [
  "promotion",
  "member",
  "coupon",
  "manual",
] as const satisfies readonly DiscountKind[];

export type SaleDiscountKind = (typeof SALE_DISCOUNT_KINDS)[number];

/** Non-item lines of a sale (`CartCharge.type`): home delivery, service, packaging (VAT-22). */
export const SALE_CHARGE_TYPES = [
  "delivery",
  "service",
  "packaging",
] as const satisfies readonly CartCharge["type"][];
export type SaleChargeType = (typeof SALE_CHARGE_TYPES)[number];

/** Every manager approval (PIN), docs/06 §3: what was approved and by whom. */
export const OVERRIDE_TYPES = [
  "discount",
  "price",
  "void",
  "return",
  "return_window",
  "credit_limit",
  "no_sale",
] as const;
export type OverrideType = (typeof OVERRIDE_TYPES)[number];

/**
 * Where refunded money goes (docs/07 §9.4, D-060): cash from the drawer, store credit, or (MFS,
 * card and bank payments only, D-159) back by the original method — sent by staff from the
 * merchant account, so it comes out of that method's clearing account.
 */
export const REFUND_CHANNELS = ["cash", "store_credit", "original_method"] as const;
export type RefundChannelValue = (typeof REFUND_CHANNELS)[number];
/**
 * Every channel a refund is recorded under. `cod`: the cash on delivery still to collect is
 * reduced (an online order that comes back before it is paid, D-122); `gift_card`: put back on
 * the gift cards the sale was paid with (D-169). Neither is chosen by a client.
 */
export const REFUND_CHANNEL_VALUES = [...REFUND_CHANNELS, "cod", "gift_card"] as const;

// ---------------------------------------------------------------------------------------------
// Shifts and the cash drawer (POS-11, POS-12, docs/07 §10)

/** Bangladeshi notes and coins in the drawer, in paisa (৳1,000 … ৳1). */
export const CASH_DENOMINATIONS_PAISA = [
  100_000, 50_000, 20_000, 10_000, 5000, 2000, 1000, 500, 200, 100,
] as const;
export type CashDenomination = (typeof CASH_DENOMINATIONS_PAISA)[number];

/** A count of notes and coins, keyed by the denomination in taka (`"1000"`, `"500"` … `"1"`). */
export const denominationCountSchema = z
  .record(z.string(), z.int().min(0).max(100_000))
  .superRefine((counts, ctx) => {
    const allowed = new Set(CASH_DENOMINATIONS_PAISA.map((value) => String(value / 100)));
    for (const key of Object.keys(counts)) {
      if (!allowed.has(key)) {
        ctx.addIssue({ code: "custom", path: [key], message: `৳${key} is not a note or coin` });
      }
    }
  });
export type DenominationCount = z.output<typeof denominationCountSchema>;

/** The cash a denomination count adds up to. */
export function denominationTotal(counts: Readonly<Record<string, number>>): Paisa {
  let total = 0n;
  for (const [key, count] of Object.entries(counts)) {
    const value = CASH_DENOMINATIONS_PAISA.find((candidate) => String(candidate / 100) === key);
    if (value === undefined) throw new RangeError(`unknown denomination: ${key}`);
    if (!Number.isSafeInteger(count) || count < 0)
      throw new RangeError(`invalid count for ৳${key}`);
    total += BigInt(value) * BigInt(count);
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("cash total too large");
  return paisa(Number(total));
}

export const openShiftBodySchema = z.strictObject({
  id: idSchema,
  /** Required unless the session is bound to a terminal. */
  terminalId: idSchema.optional(),
  openingFloatPaisa: nonNegativePaisaSchema,
  /** The float as counted, when the cashier counts it note by note. */
  floatDenominations: denominationCountSchema.nullable().default(null),
  note: nullableTextSchema(300).default(null),
});
export type OpenShiftBody = z.input<typeof openShiftBodySchema>;

/** Movements a cashier records by hand; sales, refunds and collections are written by them. */
export const MANUAL_CASH_MOVEMENT_TYPES = ["cash_in", "cash_out", "drop"] as const;

export const cashMovementBodySchema = z.strictObject({
  id: idSchema,
  type: z.enum(MANUAL_CASH_MOVEMENT_TYPES),
  amountPaisa: positivePaisaSchema,
  reason: textSchema(300),
});
export type CashMovementBody = z.input<typeof cashMovementBodySchema>;

/** Blind close (docs/07 §10.3): the count is entered before the expected amount is shown. */
export const closeShiftBodySchema = z.strictObject({
  denominations: denominationCountSchema,
  note: nullableTextSchema(500).default(null),
});
export type CloseShiftBody = z.input<typeof closeShiftBodySchema>;

export const shiftListQuerySchema = listQuerySchema({
  sort: ["openedAt", "closedAt"],
  defaultSort: "-openedAt",
  filters: {
    status: z.enum([...SHIFT_STATUSES, "all"]).default("all"),
    terminalId: idSchema.optional(),
    cashierId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CashMovementDto {
  readonly id: string;
  readonly type: CashMovementType;
  readonly amountPaisa: number;
  readonly reason: string | null;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface ShiftDto {
  readonly id: string;
  readonly number: string;
  readonly status: ShiftStatus;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly terminal: { readonly id: string; readonly code: string; readonly name: string };
  readonly cashier: { readonly id: string; readonly name: string };
  readonly businessDate: string;
  readonly openedAt: string;
  readonly openingFloatPaisa: number;
  readonly openingNote: string | null;
  readonly closedAt: string | null;
  readonly closedBy: { readonly id: string; readonly name: string } | null;
  /** Hidden from the cashier while the shift is open (blind close); always with `shift.view`. */
  readonly expectedCashPaisa: number | null;
  readonly countedCashPaisa: number | null;
  readonly variancePaisa: number | null;
  readonly denominations: Readonly<Record<string, number>> | null;
  readonly closeNote: string | null;
}

export interface ShiftReportDto {
  /** X = mid-shift (the shift stays open); Z = the end-of-shift report kept with the shift. */
  readonly kind: "x" | "z";
  readonly shift: ShiftDto;
  readonly generatedAt: string;
  readonly sales: {
    readonly count: number;
    readonly subtotalPaisa: number;
    readonly discountPaisa: number;
    readonly chargesPaisa: number;
    readonly vatPaisa: number;
    readonly roundingPaisa: number;
    readonly totalPaisa: number;
    readonly creditPaisa: number;
    readonly pointsRedeemedValuePaisa: number;
  };
  readonly voids: { readonly count: number; readonly totalPaisa: number };
  readonly returns: {
    readonly count: number;
    readonly amountPaisa: number;
    readonly refundPaisa: number;
  };
  readonly payments: readonly {
    readonly method: PaymentMethod;
    readonly count: number;
    readonly amountPaisa: number;
  }[];
  readonly refunds: readonly {
    readonly method: PaymentMethod;
    readonly amountPaisa: number;
  }[];
  /** Cash in the drawer by movement type, and what should be there (docs/07 §10.2). */
  readonly cash: {
    readonly byType: Readonly<Partial<Record<CashMovementType, number>>>;
    readonly expectedPaisa: number;
    /** Z only: what was counted and the difference. */
    readonly countedPaisa: number | null;
    readonly variancePaisa: number | null;
  };
}

// ---------------------------------------------------------------------------------------------
// POS data (task 3.8): what a web POS loads to scan and price locally with `priceCart()`

/** A sellable SKU at the branch: the engine's view plus what the counter needs to find it. */
export interface PosCatalogItemDto extends PricingItem {
  readonly barcodes: readonly { readonly code: string; readonly packQtyMilli: number }[];
  readonly unitCode: string;
  /** CAT-06: the code scale labels carry for this SKU. Always set by the API. */
  readonly scaleCode?: string | null;
  /** CAT-09: a bundle's components (they leave stock when it sells). */
  readonly bundle: {
    readonly components: readonly { variantId: string; qtyMilli: number }[];
  } | null;
  /** Stock at the branch's sellable locations (only with `stock.view`). */
  readonly onHandMilli?: number;
  /** POS-24: scan a serial for each unit. Always set by the API. */
  readonly trackSerial?: boolean;
  /** POS-24: printed on the warranty slip. Always set by the API. */
  readonly warrantyMonths?: number | null;
  /** 7.X1: the medicine class; prescription-only items need a recorded prescription. Always set by the API. */
  readonly drugClass?: DrugClass | null;
}

export interface PosCatalogDto {
  readonly branchId: string;
  readonly generatedAt: string;
  /** Changes whenever anything in the snapshot changes; send it back as `If-None-Match`. */
  readonly version: string;
  /** The acting user's discount limits and the branch's VAT, rounding and loyalty rules. */
  readonly rules: PricingRules;
  readonly items: readonly PosCatalogItemDto[];
  /** Promotions running now or starting within the next 7 days, for this branch. */
  readonly promotions: readonly PricingPromotion[];
  /** Methods the branch takes and its merchant numbers (ORG-07). Always set by the API. */
  readonly payments?: PaymentSettingsDto;
  /** The branch's receipt layout (ORG-06). Always set by the API. */
  readonly receipt?: ReceiptSettingsDto;
  /** CFD-02: the branch's customer display. Always set by the API. */
  readonly display?: CustomerDisplaySettingsDto;
  /** CAT-06: how this branch's scale labels are read, for `resolveScan()`. Always set. */
  readonly scaleFormats?: readonly ScaleBarcodeFormat[];
  /** POS-27 (D-195): whether small change may be kept for the customer, and up to how much. */
  readonly changeCredit?: PosChangeCreditSettingsDto;
}

/** POS-27 (D-195): `pos.changeCreditEnabled` and `pos.changeCreditMaxPaisa` for the branch. */
export interface PosChangeCreditSettingsDto {
  readonly enabled: boolean;
  readonly maxPaisa: number;
}

/** A counter a cashier can open a shift on (`GET /pos/terminals`). */
export interface PosTerminalDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: "web" | "desktop";
}

// ---------------------------------------------------------------------------------------------
// Manager approvals by PIN (PRC-06, CRD-04, POS-10, docs/06 §3)

/** The permission an approver needs for each kind of approval. */
export const OVERRIDE_PERMISSIONS = {
  discount: "override.discount",
  price: "override.price",
  void: "override.void",
  return: "override.return",
  return_window: "override.return",
  credit_limit: "override.credit_limit",
  no_sale: "override.no_sale",
} as const satisfies Readonly<Record<OverrideType, string>>;

/** An approval is used by the action it was given for within this time, or it lapses. */
export const OVERRIDE_TTL_MINUTES = 5;

export const createOverrideBodySchema = z.strictObject({
  id: idSchema,
  type: z.enum(OVERRIDE_TYPES),
  /** The manager approving at the counter. */
  approverId: idSchema,
  pin: z.string().regex(/^\d{4,6}$/, { error: "Enter the 4–6 digit PIN" }),
  reason: textSchema(300),
  /** What is approved (amounts, lines), checked again by the action that uses it. */
  details: z.record(z.string(), z.unknown()).default({}),
});
export type CreateOverrideBody = z.input<typeof createOverrideBodySchema>;

export const overrideApproversQuerySchema = z.strictObject({ type: z.enum(OVERRIDE_TYPES) });

export interface OverrideDto {
  readonly id: string;
  readonly type: OverrideType;
  readonly requestedBy: { readonly id: string; readonly name: string };
  readonly approvedBy: { readonly id: string; readonly name: string };
  readonly reason: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly expiresAt: string;
  readonly usedAt: string | null;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------------------------
// Sales (task 3.9, POS-01…06, 15, 16, 18, VAT-01, 06, 07)

export const MAX_SALE_LINES = 500;

const approvalIdSchema = idSchema.nullable().default(null);

/** Every payment method but points (points are given as a number of points). */
const PAYMENT_METHOD_VALUES_NO_POINTS = PAYMENT_METHODS.filter(
  (method): method is Exclude<PaymentMethod, "points"> => method !== "points",
) as [Exclude<PaymentMethod, "points">, ...Exclude<PaymentMethod, "points">[]];

export const manualDiscountSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("percent"),
    percentBp: z.int().min(1).max(10_000),
    reason: nullableTextSchema(200).default(null),
    approvalId: approvalIdSchema,
  }),
  z.strictObject({
    kind: z.literal("amount"),
    amountPaisa: positivePaisaSchema,
    reason: nullableTextSchema(200).default(null),
    approvalId: approvalIdSchema,
  }),
]);

export const saleLineInputSchema = z.strictObject({
  /** Client line id (UUIDv7); priced lines refer back to it. */
  id: idSchema,
  variantId: idSchema,
  qtyMilli: z.int().min(1).max(100_000_000),
  batchId: idSchema.nullable().default(null),
  /** The amount printed on a price-embedded scale label (docs/07 §2.4). */
  labelPricePaisa: positivePaisaSchema.nullable().default(null),
  priceOverride: z
    .strictObject({
      pricePaisa: nonNegativePaisaSchema,
      reason: nullableTextSchema(200).default(null),
      approvalId: approvalIdSchema,
    })
    .nullable()
    .default(null),
  manualDiscount: manualDiscountSchema.nullable().default(null),
  /**
   * POS-28, offline uploads only: the unit price the counter charged. When it differs from the
   * server's price at `soldAt` the sale keeps it, as a price override flagged for review.
   */
  counterUnitPricePaisa: nonNegativePaisaSchema.nullable().default(null),
  /** POS-24: the serial / IMEI of each unit of a serial-tracked product, one per piece. */
  serialNos: z.array(serialNoSchema).max(1000).default([]),
});

export const saleChargeInputSchema = z.strictObject({
  id: idSchema,
  type: z.enum(SALE_CHARGE_TYPES),
  name: textSchema(60),
  amountPaisa: positivePaisaSchema,
  vatRateBp: z.int().min(0).max(10_000),
});

export const salePaymentInputSchema = z.union([
  z.strictObject({
    id: idSchema.optional(),
    method: z.enum(PAYMENT_METHOD_VALUES_NO_POINTS),
    amountPaisa: positivePaisaSchema,
    reference: nullableTextSchema(60).default(null),
    cardBin: z
      .string()
      .regex(/^\d{4,8}$/, { error: "Only the first 4 to 8 card digits" })
      .nullable()
      .default(null),
    campaignCode: z.string().trim().toUpperCase().max(40).nullable().default(null),
    approvalId: approvalIdSchema,
    /** POS-25 (D-170): the paid dynamic Bangla QR this payment is (method `bangla_qr`). */
    intentId: idSchema.nullable().default(null),
  }),
  z.strictObject({
    id: idSchema.optional(),
    method: z.literal("points"),
    points: z.int().min(1).max(10_000_000),
  }),
]);

/** POS-32: the buyer printed on a tax invoice above the threshold (Mushak-6.3 buyer fields). */
export const saleBuyerSchema = z.strictObject({
  name: textSchema(120),
  address: textSchema(300),
  /** Registered buyers' BIN (9 or 13 digits); individuals have none. */
  bin: binSchema.nullable().default(null),
});
export type SaleBuyer = z.output<typeof saleBuyerSchema>;

/**
 * POS-27 (D-195): change the counter cannot give back in coins, credited to the customer's wallet
 * or as loyalty points instead.
 */
export const CHANGE_CREDIT_TARGETS = ["wallet", "points"] as const;
export type ChangeCreditTarget = (typeof CHANGE_CREDIT_TARGETS)[number];
export const CHANGE_CREDIT_TARGET_LABELS: Readonly<Record<ChangeCreditTarget, string>> = {
  wallet: "Wallet",
  points: "Loyalty points",
};

export const changeCreditSchema = z.strictObject({
  to: z.enum(CHANGE_CREDIT_TARGETS),
  /** Part of the change kept for the customer; the rest is handed back in cash. */
  amountPaisa: positivePaisaSchema,
});

/** The sale body's fields without the cross-field checks (held carts reuse them). */
export const saleBodyObjectSchema = z.strictObject({
  /** The sale's id: also the idempotency key (POS-18). */
  id: idSchema,
  /** POS-28: `offline` for a bill the counter queued while the connection was down. */
  origin: z.enum(SALE_ORIGINS).default("online"),
  /** Offline uploads: when the bill was made (required for them, ignored for online sales). */
  soldAt: instantSchema.nullable().default(null),
  customerId: idSchema.nullable().default(null),
  lines: z.array(saleLineInputSchema).min(1).max(MAX_SALE_LINES),
  charges: z.array(saleChargeInputSchema).max(10).default([]),
  couponCodes: z.array(z.string().trim().toUpperCase().min(1).max(40)).max(5).default([]),
  billDiscount: manualDiscountSchema.nullable().default(null),
  payments: z.array(salePaymentInputSchema).min(1).max(10),
  declinedRewardPromotionIds: z.array(idSchema).max(50).default([]),
  /** What the counter showed; the server prices the sale again and refuses a difference. */
  expectedTotalPaisa: nonNegativePaisaSchema,
  notes: nullableTextSchema(500).default(null),
  /** POS-32: required on a tax invoice above `sales.buyerDetailsThresholdPaisa`. */
  buyer: saleBuyerSchema.nullable().default(null),
  /** 7.X1: the recorded prescription that covers the bill's prescription-only medicines. */
  prescriptionId: idSchema.nullable().default(null),
  /** POS-27 (D-195): small change kept for the customer instead of handed back. */
  changeCredit: changeCreditSchema.nullable().default(null),
});

export const createSaleBodySchema = saleBodyObjectSchema
  .refine((body) => body.origin === "online" || body.soldAt !== null, {
    error: "An offline bill needs the time it was made",
    path: ["soldAt"],
  })
  .refine(
    (body) =>
      body.origin === "offline" || body.lines.every((line) => line.counterUnitPricePaisa === null),
    { error: "Only offline bills carry the counter's prices", path: ["lines"] },
  );
export type CreateSaleBody = z.input<typeof createSaleBodySchema>;

/** POS-28: a manager clears a flagged sale's review with a note. */
export const reviewSaleBodySchema = z.strictObject({ note: textSchema(500) });

export const saleListQuerySchema = listQuerySchema({
  sort: ["soldAt", "totalPaisa"],
  defaultSort: "-soldAt",
  filters: {
    ...dateRangeQueryShape,
    status: z.enum([...SALE_STATUSES, "all"]).default("all"),
    terminalId: idSchema.optional(),
    cashierId: idSchema.optional(),
    customerId: idSchema.optional(),
    shiftId: idSchema.optional(),
    /** BIZ-08: only bills with a line of this SKU (`matched` then says how much of it). */
    variantId: idSchema.optional(),
    needsReview: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface SaleLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly lineRef: string;
  readonly sourceLineRef: string | null;
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly batchId: string | null;
  readonly qtyMilli: number;
  readonly listUnitPricePaisa: number;
  readonly unitPricePaisa: number;
  readonly priceSource: SalePriceSource;
  readonly mrpPaisa: number | null;
  readonly grossPaisa: number;
  readonly discountPaisa: number;
  readonly discountKind: SaleDiscountKind | null;
  readonly promotionId: string | null;
  readonly isReward: boolean;
  readonly lineTotalPaisa: number;
  readonly billDiscountPaisa: number;
  readonly netPaisa: number;
  readonly vatRateBp: number;
  /** VAT-17: an exempt supply (no VAT, unlike a 0 % rate). Always set by the API. */
  readonly vatExempt?: boolean;
  readonly vatPaisa: number;
  readonly returnedMilli: number;
  /** Only with `cost.view`. */
  readonly unitCostPaisa?: number;
  readonly wentNegative: boolean;
}

/** A promotion's funder, as sales and returns show it (D-191). */
export interface PromotionFunderRefDto {
  readonly id: string;
  readonly name: string;
  readonly kind: PromotionFunderKind;
}

export interface SaleDto {
  readonly id: string;
  readonly invoiceNo: string;
  readonly soldAt: string;
  readonly businessDate: string;
  readonly status: SaleStatus;
  readonly origin: SaleOrigin;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly terminal: { readonly id: string; readonly code: string };
  readonly shift: { readonly id: string; readonly number: string } | null;
  readonly cashier: { readonly id: string; readonly name: string };
  readonly customer: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly lines: readonly SaleLineDto[];
  /** VAT-18 (D-187): the fiscal receipt, when the branch has a fiscal device. */
  readonly fiscal?: FiscalStampDto | null;
  /** VAT-18 (D-187): the signed cancellation of a voided sale, when it had a fiscal receipt. */
  readonly voidFiscal?: FiscalStampDto | null;
  readonly charges: readonly {
    readonly type: SaleChargeType;
    readonly name: string;
    readonly amountPaisa: number;
    readonly vatRateBp: number;
    readonly vatPaisa: number;
  }[];
  readonly payments: readonly {
    readonly method: PaymentMethod;
    readonly amountPaisa: number;
    readonly reference: string | null;
  }[];
  readonly promotions: readonly {
    readonly promotionId: string;
    readonly name: string;
    readonly discountPaisa: number;
    readonly couponId: string | null;
    /** PRC-19 (D-191): the funder's share of this discount. Always set by the API. */
    readonly fundedPaisa?: number;
    /** The promotion's funder, if any. Always set by the API. */
    readonly funder?: PromotionFunderRefDto | null;
  }[];
  readonly totals: {
    readonly subtotalPaisa: number;
    readonly lineDiscountPaisa: number;
    readonly billDiscountPaisa: number;
    readonly discountPaisa: number;
    readonly chargesPaisa: number;
    readonly netPaisa: number;
    readonly vatPaisa: number;
    readonly roundingPaisa: number;
    readonly totalPaisa: number;
    readonly paidPaisa: number;
    readonly changePaisa: number;
    readonly creditPaisa: number;
  };
  readonly vatBreakdown: readonly {
    readonly vatRateBp: number;
    readonly netPaisa: number;
    readonly vatPaisa: number;
  }[];
  readonly points: {
    readonly earned: number;
    readonly redeemed: number;
    readonly redeemedValuePaisa: number;
  };
  /**
   * POS-27 (D-195): change kept for the customer (`totals.changePaisa` is all the change; the
   * cash handed back is that less this). Always set by the API.
   */
  readonly changeCredit?: {
    readonly to: ChangeCreditTarget;
    readonly amountPaisa: number;
    /** Points credited (to `points` only). */
    readonly points: number | null;
  } | null;
  readonly vatRegistered: boolean;
  readonly bin: string | null;
  readonly pricingHash: string;
  readonly needsReview: boolean;
  /** Why the sale was flagged, and its review once a manager cleared it. Always set by the API. */
  readonly reviewNotes?: Readonly<Record<string, unknown>> | null;
  readonly voidedAt: string | null;
  readonly voidReason: string | null;
  readonly notes: string | null;
  /** Returns against this sale, oldest first. Always set by the API. */
  readonly returns?: readonly SaleReturnRefDto[];
  /** POS-32: the buyer on a tax invoice above the threshold. Always set by the API. */
  readonly buyer?: {
    readonly name: string;
    readonly address: string;
    readonly bin: string | null;
  } | null;
  /**
   * BIZ-08: with the list's `variantId` filter, what this bill sold of that SKU (net of line and
   * bill discounts, VAT included as on the lines); absent otherwise.
   */
  readonly matched?: { readonly qtyMilli: number; readonly netPaisa: number } | null;
}

// ---------------------------------------------------------------------------------------------
// Returns and voids (task 3.10, POS-09, POS-10, docs/07 §9)

export const createSaleReturnBodySchema = z.strictObject({
  /** The return's id: also the idempotency key. */
  id: idSchema,
  lines: z
    .array(
      z.strictObject({
        saleItemId: idSchema,
        qtyMilli: z.int().min(1).max(100_000_000),
        /** Resaleable goods go back to the selling floor; damaged ones to the damaged location. */
        restock: z.boolean().default(true),
        /** WMS-11: the serials of the units coming back (serial-tracked products). */
        serialNos: z.array(serialNoSchema).max(1000).default([]),
      }),
    )
    .min(1)
    .max(MAX_SALE_LINES)
    .refine((lines) => new Set(lines.map((l) => l.saleItemId)).size === lines.length, {
      error: "A line is listed twice",
    }),
  reason: textSchema(300),
  /**
   * Where money paid by MFS, card or bank goes back (D-060, D-159 Q-PR6). Omitted = the branch's
   * `sales.electronicRefundMethod`; another choice needs a manager's approval (`return`).
   */
  nonCashRefundTo: z.enum(REFUND_CHANNELS).optional(),
  /**
   * A manager's approval: for a return after the return window (`return_window` or `return`), or
   * to refund electronic payments another way than the branch setting (`return`).
   */
  approvalId: idSchema.nullable().default(null),
});
export type CreateSaleReturnBody = z.input<typeof createSaleReturnBodySchema>;

export const voidSaleBodySchema = z.strictObject({
  reason: textSchema(300),
  /** A manager's approval (`void`): a paid sale is voided only with one, on its own day. */
  approvalId: idSchema,
});
export type VoidSaleBody = z.input<typeof voidSaleBodySchema>;

/** Sale returns list (3.16): branch-scoped, newest first by default. */
export const saleReturnListQuerySchema = listQuerySchema({
  sort: ["returnedAt", "amountPaisa"],
  defaultSort: "-returnedAt",
  filters: {
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
    customerId: idSchema.optional(),
    saleId: idSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/** A return of a sale, as listed on the sale (`SaleDto.returns`). */
export interface SaleReturnRefDto {
  readonly id: string;
  readonly number: string;
  readonly returnedAt: string;
  readonly amountPaisa: number;
  readonly refundPaisa: number;
}

export interface SaleReturnDto {
  readonly id: string;
  /** VAT-18 (D-187): the credit note's fiscal receipt, when the branch has a fiscal device. */
  readonly fiscal?: FiscalStampDto | null;
  readonly number: string;
  readonly sale: { readonly id: string; readonly invoiceNo: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly businessDate: string;
  readonly returnedAt: string;
  readonly lines: readonly {
    readonly saleItemId: string;
    readonly lineNo: number;
    readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
    readonly qtyMilli: number;
    readonly amountPaisa: number;
    readonly vatPaisa: number;
    readonly restock: boolean;
  }[];
  /** Value of the returned items (their net share): points + credit reduced + refunds. */
  readonly amountPaisa: number;
  readonly vatPaisa: number;
  readonly creditReducedPaisa: number;
  /** Money given back: cash (rounded) and store credit. */
  readonly refundPaisa: number;
  readonly cashRoundingPaisa: number;
  readonly refunds: readonly {
    readonly againstMethod: PaymentMethod;
    /** `cod`: taken off the cash on delivery still to collect (D-122). */
    readonly to: RefundChannelValue | "cod" | "gift_card";
    readonly amountPaisa: number;
  }[];
  readonly pointsReversed: number;
  readonly pointsRestored: number;
  /**
   * D-159 (Q-PR7): value of kept buy-X-get-Y free items no longer earned, taken off this refund
   * (negative: given back because the free item came back too). Always set by the API.
   */
  readonly rewardDeductionPaisa?: number;
  /** PRC-19 (D-192): funded discount given back to the funders with this return. Always set by the API. */
  readonly fundedPaisa?: number;
  /** PRC-19 (D-192): the give-back per promotion and its funder. Always set by the API. */
  readonly promotions?: readonly {
    readonly promotionId: string;
    readonly name: string;
    readonly fundedPaisa: number;
    readonly funder: PromotionFunderRefDto | null;
  }[];
  readonly reason: string;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
}

// ---------------------------------------------------------------------------------------------
// Receipts (task 3.12, POS-08, VAT-02)

export const createReceiptLinkBodySchema = z.strictObject({
  /** How long the link opens the receipt (default 30 days, at most 90). */
  validDays: z.int().min(1).max(90).default(30),
  /** NTF-02: also send the link by SMS to this mobile number. */
  smsTo: bdMobileSchema.optional(),
});

export const receiptTokenParamSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, { error: "Invalid link" }),
});

export interface ReceiptLinkDto {
  /** Shown once; only its hash is stored. */
  readonly token: string;
  /** The web path that shows the receipt (`/r/<token>`). */
  readonly path: string;
  readonly expiresAt: string;
  /**
   * When `smsTo` was given: the message and its status (`sent`, `failed`, `skipped`). NTF-07
   * (D-212): it may have gone by WhatsApp first; `channel` says which.
   */
  readonly sms?: {
    readonly id: string;
    readonly status: string;
    readonly channel?: "whatsapp" | "sms";
  } | null;
}

/** Everything a receipt prints, in the Mushak-6.3 layout when the business is VAT-registered. */
export interface ReceiptDto {
  readonly kind: "tax_invoice" | "receipt";
  /** VAT-18 (D-187): the fiscal stamp to print (approval code, device), or null with no device. */
  readonly fiscal?: FiscalStampDto | null;
  /** The sale branch's receipt layout and accounts (ORG-06/07). Always set by the API. */
  readonly layout?: ReceiptSettingsDto;
  /** VAT-02: the Mushak-6.3 heading fields (null when not VAT-registered). */
  readonly mushak: {
    readonly form: "Mushak-6.3";
    readonly bin: string | null;
    readonly registeredName: string;
    readonly registeredAddress: string | null;
  } | null;
  readonly business: {
    readonly name: string;
    readonly address: string | null;
    readonly phone: string | null;
    readonly tradeLicenceNo: string | null;
  };
  readonly branch: {
    readonly code: string;
    readonly name: string;
    readonly address: string | null;
    readonly phone: string | null;
  };
  readonly invoiceNo: string;
  readonly soldAt: string;
  readonly businessDate: string;
  readonly terminalCode: string;
  /** Left out of the public receipt link. */
  readonly cashierName: string | null;
  readonly customer: {
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  } | null;
  readonly lines: readonly {
    readonly lineNo: number;
    readonly sku: string;
    readonly name: string;
    readonly qtyMilli: number;
    readonly unitPricePaisa: number;
    readonly mrpPaisa: number | null;
    readonly discountPaisa: number;
    readonly netPaisa: number;
    readonly vatRateBp: number;
    readonly vatPaisa: number;
    readonly isReward: boolean;
    /** VAT-17: exempt by law (not 0 %); printed as "VAT exempt". Set by the API once it sends it. */
    readonly vatExempt?: boolean;
  }[];
  readonly charges: readonly {
    readonly name: string;
    readonly amountPaisa: number;
    /** VAT-22: a charge (home delivery) is its own VATable line. Always set by the API. */
    readonly type?: SaleChargeType;
    readonly vatRateBp?: number;
    readonly vatPaisa?: number;
  }[];
  readonly totals: SaleDto["totals"];
  readonly vatBreakdown: SaleDto["vatBreakdown"];
  readonly payments: readonly {
    readonly method: PaymentMethod;
    readonly amountPaisa: number;
    /** Only the last 4 characters of a transaction or approval reference. */
    readonly reference: string | null;
  }[];
  readonly savingsPaisa: number;
  readonly points: { readonly earned: number; readonly redeemed: number } | null;
  readonly status: SaleStatus;
  /** A reprint carries the DUPLICATE mark (POS-08). */
  readonly duplicate: boolean;
  readonly printCount: number;
  /** Printed as a barcode: the return counter scans it. */
  readonly barcode: string;
  /** POS-32: printed in the buyer block of Mushak-6.3. Always set by the API. */
  readonly buyer?: {
    readonly name: string;
    readonly address: string;
    readonly bin: string | null;
  } | null;
}

// ---------------------------------------------------------------------------------------------
// Held bills (POS-07): a cashier may put several bills aside and recall them

/** A bill as it stands on the counter: everything of a sale but its payments. */
export const heldCartSchema = saleBodyObjectSchema
  .omit({
    id: true,
    prescriptionId: true,
    payments: true,
    expectedTotalPaisa: true,
    notes: true,
    origin: true,
    soldAt: true,
    changeCredit: true,
  })
  .extend({ payments: z.array(salePaymentInputSchema).max(10).default([]) });

export const holdCartBodySchema = z.strictObject({
  id: idSchema,
  /** What the cashier calls it ("blue shirt", the customer's name). */
  label: textSchema(60),
  cart: heldCartSchema,
});
export type HoldCartBody = z.input<typeof holdCartBodySchema>;

export interface HeldCartDto {
  readonly id: string;
  readonly label: string;
  readonly cart: z.output<typeof heldCartSchema>;
  readonly lineCount: number;
  readonly terminal: { readonly id: string; readonly code: string };
  readonly cashier: { readonly id: string; readonly name: string };
  readonly createdAt: string;
}

// ---------------------------------------------------------------------------------------------
// Counter activity (POS-02, POS-21): bills cancelled before payment and removed lines

/** RPT-06: `drawer_opened` is a no-sale opening of the cash drawer (it has no lines). */
export const POS_EVENT_TYPES = ["bill_cancelled", "line_removed", "drawer_opened"] as const;
export type PosEventType = (typeof POS_EVENT_TYPES)[number];

export const posEventInputSchema = z
  .strictObject({
    id: idSchema,
    type: z.enum(POS_EVENT_TYPES),
    /** When it happened on the counter (an offline counter sends its events later). */
    occurredAt: instantSchema,
    /** The counter's id of the bill, so the events of one bill can be read together. */
    cartId: idSchema,
    lines: z
      .array(
        z.strictObject({
          variantId: idSchema,
          qtyMilli: positiveMilliQtySchema,
          /** The unit price the counter showed; the line's value is worked out by the server. */
          unitPricePaisa: nonNegativePaisaSchema,
        }),
      )
      .max(200),
    reason: textSchema(300),
    /** A manager's approval, when the counter asked for one. */
    approvalId: idSchema.nullable().default(null),
  })
  .refine((event) => (event.type === "drawer_opened") === (event.lines.length === 0), {
    error: "A drawer open has no lines; a cancelled bill or removed line has at least one",
    path: ["lines"],
  });

export const recordPosEventsBodySchema = z.strictObject({
  events: z.array(posEventInputSchema).min(1).max(100),
});
export type RecordPosEventsBody = z.input<typeof recordPosEventsBodySchema>;

export const posEventListQuerySchema = listQuerySchema({
  sort: ["occurredAt", "amountPaisa"],
  defaultSort: "-occurredAt",
  filters: {
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
    terminalId: idSchema.optional(),
    cashierId: idSchema.optional(),
    shiftId: idSchema.optional(),
    type: z.enum(POS_EVENT_TYPES).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PosEventDto {
  readonly id: string;
  readonly type: PosEventType;
  readonly occurredAt: string;
  readonly recordedAt: string;
  readonly businessDate: string;
  readonly cartId: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly terminal: { readonly id: string; readonly code: string } | null;
  readonly shift: { readonly id: string; readonly number: string } | null;
  readonly cashier: { readonly id: string; readonly name: string };
  readonly lines: readonly {
    readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
    readonly qtyMilli: number;
    readonly unitPricePaisa: number;
    readonly amountPaisa: number;
  }[];
  /** Value of the lines at the prices shown (Σ unit price × quantity). */
  readonly amountPaisa: number;
  readonly reason: string;
  readonly approvalId: string | null;
}

/** VAT-20: `GET /sales/invoice-chain/verify?terminalId=` — one counter's invoice hash chain. */
export interface InvoiceChainCheckDto {
  readonly terminalId: string;
  /** Invoices in the chain (those issued before chaining began are not counted). */
  readonly checked: number;
  readonly intact: boolean;
  /** The first link that does not match, or the head when the newest invoice is missing. */
  readonly brokenAt: { readonly seq: number | null; readonly invoiceNo: string } | null;
}

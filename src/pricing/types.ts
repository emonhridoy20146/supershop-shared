/**
 * Inputs and outputs of the pricing engine (`priceCart`, docs/07-business-rules.md §1–§5, §11).
 *
 * The engine is pure: the same cart, snapshot and rules always give the same result, on the API
 * (authoritative recompute), the web POS, the storefront and the offline desktop POS. Money is
 * integer paisa and quantity integer milli-units everywhere (plain `number`s that must be safe
 * integers; the engine checks them and throws `RangeError` on malformed data).
 *
 * - The **cart** is what the cashier or customer did: items, quantities, coupons, manual
 *   discounts, payments. A client sends it; the server never trusts anything else from a client.
 * - The **snapshot** is what the data source knows: prices, promotions, coupons, the customer.
 *   The API builds it from the database, the desktop POS from its synced SQLite copy.
 * - The **rules** are settings of the business, the branch and the acting user.
 */
import type { SaleType } from "../schemas/catalog";
import type {
  PromotionConfig,
  PromotionEligibility,
  PromotionSchedule,
  PromotionTarget,
  PromotionTender,
  PromotionFundingSource,
  PromotionType,
} from "../schemas/promotions";
import type { ProductStatus } from "../schemas/catalog";
import type { BusinessRule } from "../rules";
import type { PaymentMethod, SaleChannel } from "./constants";

// ---------------------------------------------------------------------------------------------
// Cart (client input)

/** A manual discount given by the cashier (PRC-06). */
export type ManualDiscount =
  | {
      readonly kind: "percent";
      readonly percentBp: number;
      readonly reason?: string | null;
      /** The `overrides` row of the manager PIN approval, when the discount is above the limit. */
      readonly approvalId?: string | null;
    }
  | {
      readonly kind: "amount";
      readonly amountPaisa: number;
      readonly reason?: string | null;
      readonly approvalId?: string | null;
    };

export interface CartLine {
  /** Client-generated line id (UUIDv7); output lines refer back to it. */
  readonly id: string;
  readonly variantId: string;
  readonly qtyMilli: number;
  /** The batch being sold, when known (expiry check, batch MRP — CAT-18). */
  readonly batchId?: string | null;
  /**
   * Price printed on a price-embedded scale label (docs/07 §2.4). The line then costs exactly this
   * amount; quantity tiers and customer prices do not re-price it.
   */
  readonly labelPricePaisa?: number | null;
  /** A price typed at the POS (`override.price`, always needs approval). */
  readonly priceOverride?: {
    readonly pricePaisa: number;
    readonly reason?: string | null;
    readonly approvalId?: string | null;
  } | null;
  readonly manualDiscount?: ManualDiscount | null;
}

/** A non-item line such as the home-delivery charge (VAT-22). Never discounted, earns no points. */
export interface CartCharge {
  readonly id: string;
  readonly type: "delivery" | "service" | "packaging";
  readonly name: string;
  readonly amountPaisa: number;
  readonly vatRateBp: number;
}

export type CartPayment =
  | {
      readonly id?: string;
      readonly method: Exclude<PaymentMethod, "points">;
      readonly amountPaisa: number;
      /** MFS trxID, card approval code, cheque or transfer reference. */
      readonly reference?: string | null;
      /** First 6–8 card digits, for card offers (PRC-14, POS-34). */
      readonly cardBin?: string | null;
      /** POS-34: the card's last 4 digits from the terminal (with the BIN, the masked card). */
      readonly cardLast4?: string | null;
      /** Wallet campaign code entered with the payment (PRC-14). */
      readonly campaignCode?: string | null;
      /** Manager approval of an over-limit credit sale (CRD-04), when one was given. */
      readonly approvalId?: string | null;
      /** POS-25: the paid dynamic Bangla QR this payment is (method bangla_qr). */
      readonly intentId?: string | null;
    }
  | {
      readonly id?: string;
      readonly method: "points";
      /** Points redeemed; their value is `points × redeemValuePaisa` (docs/07 §11.2). */
      readonly points: number;
    };

export interface PricingCart {
  readonly branchId: string;
  readonly channel: SaleChannel;
  /** When the sale happens (`sold_at`, ISO-8601). The API prices a sale at its own `soldAt`. */
  readonly at: string;
  readonly customerId?: string | null;
  readonly lines: readonly CartLine[];
  readonly charges?: readonly CartCharge[];
  readonly couponCodes?: readonly string[];
  readonly billDiscount?: ManualDiscount | null;
  readonly payments?: readonly CartPayment[];
  /** Rewards the customer declined: these promotions add no free line on their own. */
  readonly declinedRewardPromotionIds?: readonly string[];
}

// ---------------------------------------------------------------------------------------------
// Snapshot (data source input)

/** A price that applies from a quantity of the SKU in the cart (tiers, group and contract prices). */
export interface QuantityPrice {
  /** 0 or omitted = from the first unit. */
  readonly minQtyMilli?: number;
  readonly pricePaisa: number;
}

export interface PricingBatch {
  readonly batchId: string;
  /** `YYYY-MM-DD`, or null for stock without expiry. */
  readonly expiryDate: string | null;
  /** MRP printed on this batch (CAT-18); null = the variant's MRP applies. */
  readonly mrpPaisa: number | null;
  /** PRC-09: markdown price of this near-expiry batch, when lower than the shelf price. */
  readonly markdownPricePaisa?: number | null;
}

/** One sellable SKU as the data source knows it at this branch. */
export interface PricingItem {
  readonly variantId: string;
  readonly productId: string;
  readonly sku: string;
  readonly name: string;
  /** The SKU's category and every ancestor (for category targets). */
  readonly categoryIds: readonly string[];
  readonly brandId: string | null;
  readonly saleType: SaleType;
  /** Effective status (stricter of product and variant). Blocked items cannot be sold. */
  readonly status: ProductStatus;
  /** Set when selling is blocked at this branch for another reason (CAT-21 tobacco near a school). */
  readonly saleBlockedReason?: string | null;
  readonly vatRateBp: number;
  /** VAT-17: exempt supplies (distinct from a 0% rate). */
  readonly vatExempt?: boolean;
  /** The variant's base price (VAT included). */
  readonly basePricePaisa: number;
  /** Region/zone price group (PRC-12). */
  readonly zonePricePaisa?: number | null;
  /** Branch override (PRC-01). */
  readonly branchPricePaisa?: number | null;
  readonly mrpPaisa: number | null;
  /** PRC-10: government-fixed maximum; selling above it is blocked. */
  readonly governmentMaxPricePaisa?: number | null;
  /** PRC-08 quantity tiers. */
  readonly tiers?: readonly QuantityPrice[];
  /** CUS-04 customer-group prices. */
  readonly groupPrices?: readonly (QuantityPrice & { readonly groupId: string })[];
  /** B2B-02 contract price lists. */
  readonly priceListPrices?: readonly (QuantityPrice & { readonly priceListId: string })[];
  /** PRC-17: excluded from promotions and member discounts (item flag or any category flag). */
  readonly promotionExcluded?: boolean;
  /**
   * PRC-18: no promotion, coupon, free item, member or manual discount of any kind, and no tier,
   * customer, contract or markdown price (infant formula under the Breast-milk Substitutes Act).
   */
  readonly discountRestricted?: boolean;
  /** Earns no loyalty points (excluded categories, docs/07 §11.1). */
  readonly pointsExcluded?: boolean;
  /** PRC-20: most a customer may buy in the limit period (walk-in customers: per bill). */
  readonly purchaseLimitMilli?: number | null;
  readonly batches?: readonly PricingBatch[];
}

/** A promotion as the engine sees it (from `promotions` + targets + branches + usage). */
export interface PricingPromotion {
  readonly id: string;
  readonly name: string;
  readonly config: PromotionConfig;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly schedule?: PromotionSchedule | null;
  /** Higher wins a tie in saving. */
  readonly priority: number;
  /** Empty = every branch. */
  readonly branchIds: readonly string[];
  /** Empty = every channel. */
  readonly channels: readonly SaleChannel[];
  readonly appliesToAll: boolean;
  readonly targets: readonly PromotionTarget[];
  readonly exclusions: readonly PromotionTarget[];
  readonly eligibility: PromotionEligibility;
  readonly couponOnly: boolean;
  readonly tender?: PromotionTender | null;
  readonly maxDiscountPerBillPaisa?: number | null;
  /**
   * What is left of the campaign and per-customer budgets for this cart (the smaller of the two),
   * computed by the data source; null = unlimited. 0 = exhausted.
   */
  readonly remainingBudgetPaisa?: number | null;
  /** Uses left (campaign or this customer, the smaller); null = unlimited. 0 = exhausted. */
  readonly remainingUses?: number | null;
  readonly funding?: {
    readonly source: PromotionFundingSource;
    readonly funderId: string | null;
    readonly shareBp: number;
  } | null;
}

export interface PricingCoupon {
  readonly code: string;
  readonly promotionId: string;
  readonly minBillPaisa: number;
  readonly validFrom?: string | null;
  readonly validTo?: string | null;
  readonly isActive?: boolean;
  /** Uses left overall and for this customer (null = unlimited). */
  readonly remainingUses?: number | null;
  readonly remainingUsesForCustomer?: number | null;
  /** Needs an identified customer (per-customer limit or a coupon issued to one customer). */
  readonly requiresCustomer?: boolean;
  /** Issued to this customer only (MKT-08). */
  readonly customerId?: string | null;
}

export interface PricingCustomer {
  readonly id: string;
  readonly groupId: string | null;
  /** `customer_groups.discount_bp`: a member discount competing with line promotions. */
  readonly groupDiscountBp?: number | null;
  readonly tierId?: string | null;
  /** MKT-01 tier earn multiplier (10000 = ×1). */
  readonly earnMultiplierBp?: number | null;
  /** CUS-07 (D-197): false when the customer has not said yes to loyalty; earns no points. */
  readonly earnsPoints?: boolean;
  readonly priceListId?: string | null;
  readonly pointsBalance?: number | null;
  /** Credit still available (limit − balance − holds, or the offline cap); null = no account. */
  readonly creditAvailablePaisa?: number | null;
  /** PRC-20: quantity already bought per variant within each limit's period. */
  readonly purchasedMilli?: Readonly<Record<string, number>>;
}

export interface PricingSnapshot {
  /** At least every variant in the cart and every auto-added reward variant. */
  readonly items: readonly PricingItem[];
  readonly promotions: readonly PricingPromotion[];
  readonly coupons?: readonly PricingCoupon[];
  /** The customer of `cart.customerId`, resolved by the data source. */
  readonly customer?: PricingCustomer | null;
}

// ---------------------------------------------------------------------------------------------
// Rules (settings)

export interface DiscountLimits {
  /** Largest manual line discount the acting user may give without approval (share of the line). */
  readonly lineBp: number;
  /** Largest manual bill discount without approval (share of the bill). */
  readonly billBp: number;
  readonly linePaisa?: number | null;
  readonly billPaisa?: number | null;
}

/** CUS-03 and docs/07 §11. */
export interface LoyaltyRule {
  /** Points are earned per this much eligible spend (e.g. 10000 = per ৳100). */
  readonly earnUnitPaisa: number;
  readonly pointsPerUnit: number;
  /** Value of one point when redeemed. */
  readonly redeemValuePaisa: number;
  /** Redemptions are multiples of this many points. */
  readonly minRedeemPoints: number;
  readonly expiryMonths?: number | null;
}

export interface PricingRules {
  readonly vatRegistered: boolean;
  /** `sales.cashRoundingStepPaisa`. */
  readonly cashRoundingStepPaisa: number;
  readonly discountLimits: DiscountLimits;
  /** Null when the loyalty programme is off. */
  readonly loyalty?: LoyaltyRule | null;
}

// ---------------------------------------------------------------------------------------------
// Result

export const PRICING_ISSUE_CODES = [
  "UNKNOWN_ITEM",
  "UNKNOWN_BATCH",
  "QTY_INVALID",
  "QTY_NOT_WHOLE",
  "PRODUCT_BLOCKED",
  "BATCH_EXPIRED",
  "PRICE_ABOVE_MRP",
  "PRICE_CAPPED_AT_MRP",
  "PRICE_ABOVE_GOVERNMENT_MAX",
  "PRICE_OVERRIDE",
  "DISCOUNT_LIMIT",
  "DISCOUNT_TOO_LARGE",
  "DISCOUNT_RESTRICTED",
  "PURCHASE_LIMIT",
  "COUPON_INVALID",
  "COUPON_NOT_APPLICABLE",
  "COUPON_MIN_BILL",
  "COUPON_USED_UP",
  "COUPON_NEEDS_CUSTOMER",
  "PAYMENT_INVALID",
  "CHANGE_NOT_CASH",
  "POINTS_NEED_CUSTOMER",
  "POINTS_DISABLED",
  "POINTS_INSUFFICIENT",
  "POINTS_MIN_REDEEM",
  "POINTS_EXCEED_TOTAL",
  "CREDIT_NEEDS_CUSTOMER",
  "CREDIT_ACCOUNT_INACTIVE",
  "CREDIT_LIMIT",
] as const;
export type PricingIssueCode = (typeof PRICING_ISSUE_CODES)[number];

/**
 * - `error`: the cart cannot be completed as it is.
 * - `approval`: it can be completed once a manager approves (PIN + reason, `overrides` row);
 *   `approved` says whether the cart already carries the approval reference.
 * - `warning`: shown to the cashier; nothing blocks.
 */
export type PricingIssueSeverity = "error" | "approval" | "warning";

export interface PricingIssue {
  readonly code: PricingIssueCode;
  readonly severity: PricingIssueSeverity;
  readonly message: string;
  /** The business rule the API reports (`details.rule`), where one exists. */
  readonly rule: BusinessRule | null;
  readonly lineId?: string;
  readonly promotionId?: string;
  readonly couponCode?: string;
  readonly approved?: boolean;
}

export type PriceSource =
  | "base"
  | "zone"
  | "branch"
  | "tier"
  | "group"
  | "price_list"
  | "markdown"
  | "override"
  | "label"
  | "mrp_cap";

/** Where a line discount came from: shown separately on the customer display (CFD-07). */
export type DiscountKind = "promotion" | "member" | "coupon" | "manual";

export interface PricedLine {
  /** The input line id, or a derived id for a split free part / added reward line. */
  readonly lineId: string;
  /** The cart line this came from; null for a reward line the engine added. */
  readonly sourceLineId: string | null;
  readonly lineNo: number;
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly batchId: string | null;
  readonly qtyMilli: number;
  /** Shelf price (branch override, else zone, else base). */
  readonly listUnitPricePaisa: number;
  /** Price per unit charged before discounts (after tiers, customer prices, MRP cap). */
  readonly unitPricePaisa: number;
  readonly priceSource: PriceSource;
  /** The MRP the guard checked (batch MRP when the batch has one). */
  readonly mrpPaisa: number | null;
  /** `unit price × qty` (or the label amount): this line's part of the subtotal. */
  readonly grossPaisa: number;
  readonly promotionId: string | null;
  /** Line promotion, member discount or manual line discount (one of them, docs/07 §4.1). */
  readonly lineDiscountPaisa: number;
  readonly lineDiscountKind: DiscountKind | null;
  /** A free (or part-price) reward line of a buy-X-get-Y or cheapest-free promotion. */
  readonly isReward: boolean;
  /** `gross − line discount` (`sale_items.line_total_paisa`). */
  readonly lineTotalPaisa: number;
  /** This line's share of every bill-level discount (`allocate()` by line total). */
  readonly billDiscountPaisa: number;
  /** What the line really costs the customer: the base for VAT and refunds. */
  readonly netPaisa: number;
  /** 0 when the business is not VAT-registered (docs/07 §3.6). */
  readonly vatRateBp: number;
  readonly vatExempt: boolean;
  readonly vatPaisa: number;
  /** The part of `netPaisa` that earns loyalty points (after the part paid with points). */
  readonly pointsEligiblePaisa: number;
}

export interface PricedCharge {
  readonly chargeId: string;
  readonly type: CartCharge["type"];
  readonly name: string;
  readonly amountPaisa: number;
  readonly vatRateBp: number;
  readonly vatPaisa: number;
}

export interface AppliedPromotion {
  readonly promotionId: string;
  readonly name: string;
  readonly type: PromotionType;
  readonly kind: Exclude<DiscountKind, "manual">;
  readonly discountPaisa: number;
  /** Times a group promotion applied (sets, bundles, buy-X-get-Y rounds); 1 otherwise. */
  readonly applications: number;
  readonly couponCode: string | null;
  /** PRC-19: the funder's share of `discountPaisa`. */
  readonly fundedPaisa: number;
  readonly funderId: string | null;
  readonly lineIds: readonly string[];
  /** Buy-X-get-Y: the deal's quantities, kept with the sale for returns (D-159, Q-PR7). */
  readonly rewardRule?: { readonly buyQtyMilli: number; readonly getQtyMilli: number };
}

export interface BillDiscountApplied {
  readonly kind: Exclude<DiscountKind, "member">;
  readonly promotionId: string | null;
  readonly couponCode: string | null;
  readonly amountPaisa: number;
}

export interface PricedPayment {
  readonly id: string | null;
  readonly method: PaymentMethod;
  readonly amountPaisa: number;
  readonly points: number | null;
  readonly reference: string | null;
  readonly cardBin: string | null;
  /** POS-34: a card's last 4 digits (set for every payment the engine prices). */
  readonly cardLast4?: string | null;
}

export interface RewardHint {
  readonly promotionId: string;
  /** The variant to add, when the promotion names one. */
  readonly variantId: string | null;
  readonly qtyMilli: number;
}

export interface PricingTotals {
  /** Σ line gross: before any discount. */
  readonly subtotalPaisa: number;
  readonly lineDiscountPaisa: number;
  readonly billDiscountPaisa: number;
  /** `lineDiscount + billDiscount`. */
  readonly discountPaisa: number;
  readonly chargesPaisa: number;
  /** `subtotal − discount + charges`, VAT inclusive. */
  readonly netPaisa: number;
  /** Σ line VAT + charge VAT; information only, already inside `net`. */
  readonly vatPaisa: number;
  /** Cash rounding: non-zero only when a part is paid in cash. */
  readonly roundingPaisa: number;
  /** `net + rounding`. */
  readonly totalPaisa: number;
  /** The total if the customer pays (partly) in cash: shown before a method is chosen. */
  readonly cashTotalPaisa: number;
  /** Σ payments, change included. */
  readonly paidPaisa: number;
  readonly changePaisa: number;
  /** What is still to pay. */
  readonly balanceDuePaisa: number;
  readonly creditPaisa: number;
  readonly pointsRedeemed: number;
  readonly pointsRedeemedValuePaisa: number;
}

export interface PricingSavings {
  readonly promotionPaisa: number;
  readonly memberPaisa: number;
  readonly couponPaisa: number;
  readonly manualPaisa: number;
  /** Quantity tier prices below the shelf price. */
  readonly quantityPricePaisa: number;
  /** Everything above: shelf value − what the customer pays for the items ("you saved"). */
  readonly totalPaisa: number;
  /** Shelf price below MRP, for lines with an MRP (information). */
  readonly belowMrpPaisa: number;
}

export interface VatSummaryRow {
  readonly vatRateBp: number;
  readonly vatExempt: boolean;
  /** VAT-inclusive value of the lines and charges at this rate. */
  readonly grossPaisa: number;
  readonly vatPaisa: number;
}

export interface PricingResult {
  readonly engineVersion: string;
  readonly businessDate: string;
  readonly lines: readonly PricedLine[];
  readonly charges: readonly PricedCharge[];
  readonly promotions: readonly AppliedPromotion[];
  readonly billDiscounts: readonly BillDiscountApplied[];
  readonly payments: readonly PricedPayment[];
  readonly totals: PricingTotals;
  readonly savings: PricingSavings;
  readonly vatSummary: readonly VatSummaryRow[];
  readonly points: {
    readonly eligiblePaisa: number;
    readonly earned: number;
    readonly redeemed: number;
    readonly redeemedValuePaisa: number;
  };
  readonly issues: readonly PricingIssue[];
  readonly rewardHints: readonly RewardHint[];
  readonly status: {
    /** An `error` issue exists. */
    readonly blocked: boolean;
    /** An `approval` issue without its approval reference exists. */
    readonly needsApproval: boolean;
    readonly fullyPaid: boolean;
    /** Not blocked, nothing waiting for approval, and fully paid. */
    readonly canComplete: boolean;
  };
  /** SHA-256 of the canonical inputs (docs/07 §5). */
  readonly pricingHash: string;
}

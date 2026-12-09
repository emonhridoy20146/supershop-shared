/**
 * Zod-free constants of `schemas/promotions.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/promotions.ts` re-exports them.
 */
import type { PromotionStatus, PromotionType } from "../schemas/promotions";

export const PROMOTION_TYPES = [
  "percent",
  "amount",
  "fixed_price",
  "buy_x_get_y",
  "multi_buy",
  "bill_discount",
  "bundle_price",
  "mix_and_match",
] as const;

export const PROMOTION_TYPE_LABELS: Readonly<Record<PromotionType, string>> = {
  percent: "Percentage off",
  amount: "Amount off each unit",
  fixed_price: "Special price",
  buy_x_get_y: "Buy X get Y",
  multi_buy: "Buy N for a set price",
  bill_discount: "Bill discount",
  bundle_price: "Bundle price",
  mix_and_match: "Mix and match",
};

/** Promotion types that price one line on its own. */
export const LINE_PROMOTION_TYPES = ["percent", "amount", "fixed_price"] as const;

/** Promotion types that combine units across lines. */
export const GROUP_PROMOTION_TYPES = [
  "buy_x_get_y",
  "multi_buy",
  "bundle_price",
  "mix_and_match",
] as const;

export const PROMOTION_TARGET_TYPES = ["variant", "product", "category", "brand"] as const;

/** Who pays for a promotion (PRC-15, PRC-19). */
export const PROMOTION_FUNDING_SOURCES = ["shop", "supplier", "brand", "mfs", "bank"] as const;

export const MAX_PROMOTION_TARGETS = 500;

export const PROMOTION_STATUSES = ["scheduled", "running", "ended", "inactive"] as const;

/** Running, scheduled, ended or switched off, at the instant `now`. */
export function promotionStatus(
  promotion: {
    readonly isActive: boolean;
    readonly startsAt: string;
    readonly endsAt: string | null;
  },
  now: string,
): PromotionStatus {
  if (!promotion.isActive) return "inactive";
  const at = Date.parse(now);
  if (Date.parse(promotion.startsAt) > at) return "scheduled";
  if (promotion.endsAt !== null && Date.parse(promotion.endsAt) <= at) return "ended";
  return "running";
}

// ---------------------------------------------------------------------------------------------
// Coupons (PRC-07)

/** Coupon codes are matched without regard to case and surrounding spaces. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

// ---------------------------------------------------------------------------------------------
// Quantity price tiers (PRC-08)

export const MAX_PRICE_TIERS = 10;

// ---------------------------------------------------------------------------------------------
// Per-customer purchase limits during shortages (PRC-20)

export const PURCHASE_LIMIT_PERIODS = ["bill", "day", "week", "month"] as const;

const BASIS_POINTS = 10_000n;

/**
 * PRC-15 (D-191): the discount a funder cap still allows. A funder paying `shareBp` of each
 * discount reaches `remainingFundedPaisa` after this much discount (rounded down, so the cap holds).
 */
export function discountAllowedByFunderCap(remainingFundedPaisa: number, shareBp: number): number {
  if (shareBp <= 0) return Number.MAX_SAFE_INTEGER;
  if (remainingFundedPaisa <= 0) return 0;
  return Number((BigInt(remainingFundedPaisa) * BASIS_POINTS) / BigInt(shareBp));
}

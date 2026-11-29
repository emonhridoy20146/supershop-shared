/** Builders for pricing-engine tests (not exported from the package). */
import type { PromotionConfigInput } from "../schemas/promotions";
import { promotionConfigSchema } from "../schemas/promotions";
import type {
  CartLine,
  PricingCart,
  PricingItem,
  PricingPromotion,
  PricingRules,
  PricingSnapshot,
} from "./types";

export const BRANCH = "01900000-0000-7000-8000-000000000001";
export const AT = "2026-12-01T06:00:00.000Z"; // 12:00 in Dhaka, a Tuesday

let counter = 0;

/** A UUIDv7-shaped id derived from a short label, so schemas accept it and tests can read it. */
export function uuidFor(label: string): string {
  const hex = [...label.slice(0, 6)]
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("");
  return `01900000-0000-7000-8000-${hex.padStart(12, "0")}`;
}

export function item(overrides: Partial<PricingItem> & { sku: string }): PricingItem {
  return {
    variantId: overrides.variantId ?? uuidFor(overrides.sku),
    productId: overrides.productId ?? `p-${overrides.sku}`,
    name: overrides.name ?? overrides.sku,
    categoryIds: [],
    brandId: null,
    saleType: "piece",
    status: "active",
    vatRateBp: 0,
    basePricePaisa: 10_000,
    mrpPaisa: null,
    ...overrides,
  };
}

export function line(variantId: string, qtyMilli: number, extra: Partial<CartLine> = {}): CartLine {
  return {
    id: extra.id ?? `l-${variantId}-${qtyMilli}-${(counter += 1)}`,
    variantId,
    qtyMilli,
    ...extra,
  };
}

export function cart(lines: CartLine[], extra: Partial<PricingCart> = {}): PricingCart {
  return { branchId: BRANCH, channel: "pos", at: AT, lines, ...extra };
}

export function promotion(
  config: PromotionConfigInput,
  extra: Partial<PricingPromotion> = {},
): PricingPromotion {
  return {
    id: extra.id ?? `promo-${(counter += 1).toString().padStart(4, "0")}`,
    name: extra.name ?? config.type,
    config: promotionConfigSchema.parse(config),
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: null,
    priority: 0,
    branchIds: [],
    channels: [],
    appliesToAll: false,
    targets: [],
    exclusions: [],
    eligibility: { memberOnly: false, customerGroupIds: [], tierIds: [] },
    couponOnly: false,
    ...extra,
  };
}

export const RULES: PricingRules = {
  vatRegistered: true,
  cashRoundingStepPaisa: 100,
  discountLimits: { lineBp: 1000, billBp: 500 },
  loyalty: { earnUnitPaisa: 10_000, pointsPerUnit: 1, redeemValuePaisa: 100, minRedeemPoints: 10 },
};

export function snapshot(
  items: PricingItem[],
  extra: Partial<PricingSnapshot> = {},
): PricingSnapshot {
  return { items, promotions: [], ...extra };
}

export const variantTarget = (variantId: string) => ({ type: "variant" as const, id: variantId });

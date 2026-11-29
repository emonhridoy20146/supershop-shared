/** Which items a promotion touches and whether it may apply to this cart at all. */
import type { PromotionTarget } from "../schemas/promotions";
import { normalizeCouponCode } from "../schemas/promotions";
import { isPromotionLive } from "./schedule";
import type {
  CartPayment,
  DiscountKind,
  PricingCart,
  PricingCustomer,
  PricingItem,
  PricingPromotion,
} from "./types";

export interface TargetSet {
  readonly variants: ReadonlySet<string>;
  readonly products: ReadonlySet<string>;
  readonly categories: ReadonlySet<string>;
  readonly brands: ReadonlySet<string>;
  readonly empty: boolean;
}

export function compileTargets(targets: readonly PromotionTarget[]): TargetSet {
  const sets = {
    variants: new Set<string>(),
    products: new Set<string>(),
    categories: new Set<string>(),
    brands: new Set<string>(),
  };
  for (const target of targets) {
    if (target.type === "variant") sets.variants.add(target.id);
    else if (target.type === "product") sets.products.add(target.id);
    else if (target.type === "category") sets.categories.add(target.id);
    else sets.brands.add(target.id);
  }
  return { ...sets, empty: targets.length === 0 };
}

export function matchesTargets(item: PricingItem, set: TargetSet): boolean {
  return (
    set.variants.has(item.variantId) ||
    set.products.has(item.productId) ||
    (item.brandId !== null && set.brands.has(item.brandId)) ||
    item.categoryIds.some((id) => set.categories.has(id))
  );
}

/** A promotion with its targets compiled once per cart. */
export interface CompiledPromotion {
  readonly promotion: PricingPromotion;
  readonly targets: TargetSet;
  readonly exclusions: TargetSet;
  readonly kind: Exclude<DiscountKind, "manual">;
  /** The accepted coupon that unlocks a coupon-only promotion. */
  readonly couponCode: string | null;
}

export function compilePromotion(
  promotion: PricingPromotion,
  couponCode: string | null,
): CompiledPromotion {
  const { eligibility } = promotion;
  const member =
    eligibility.memberOnly ||
    eligibility.customerGroupIds.length > 0 ||
    eligibility.tierIds.length > 0;
  return {
    promotion,
    targets: compileTargets(promotion.targets),
    exclusions: compileTargets(promotion.exclusions),
    kind: promotion.couponOnly ? "coupon" : member ? "member" : "promotion",
    couponCode,
  };
}

/** Items a promotion may discount: never excluded or restricted ones (PRC-17, PRC-18). */
export function promotionCovers(compiled: CompiledPromotion, item: PricingItem): boolean {
  if (item.promotionExcluded === true || item.discountRestricted === true) return false;
  if (matchesTargets(item, compiled.exclusions)) return false;
  const { promotion } = compiled;
  if (promotion.appliesToAll) return true;
  if (promotion.config.type === "bill_discount" && compiled.targets.empty) return true;
  return matchesTargets(item, compiled.targets);
}

/** The same, against an arbitrary target list inside the promotion's config. */
export function promotionCoversTargets(
  compiled: CompiledPromotion,
  targets: TargetSet,
  item: PricingItem,
): boolean {
  if (item.promotionExcluded === true || item.discountRestricted === true) return false;
  if (matchesTargets(item, compiled.exclusions)) return false;
  return matchesTargets(item, targets);
}

function tenderMatches(
  tender: NonNullable<PricingPromotion["tender"]>,
  payments: readonly CartPayment[],
  pointsValue: (points: number) => number,
): boolean {
  return payments.some((payment) => {
    if (!tender.methods.includes(payment.method)) return false;
    const amount = payment.method === "points" ? pointsValue(payment.points) : payment.amountPaisa;
    if (amount < tender.minTenderPaisa || amount <= 0) return false;
    if (payment.method === "points") {
      return tender.cardBinPrefixes.length === 0 && tender.campaignCodes.length === 0;
    }
    if (tender.cardBinPrefixes.length > 0) {
      const bin = payment.cardBin ?? "";
      if (!tender.cardBinPrefixes.some((prefix) => bin.startsWith(prefix))) return false;
    }
    if (tender.campaignCodes.length > 0) {
      const code = normalizeCouponCode(payment.campaignCode ?? "");
      if (!tender.campaignCodes.includes(code)) return false;
    }
    return true;
  });
}

/**
 * Everything about a promotion that does not depend on the lines: live at the sale's time, this
 * branch and channel, this customer, its coupon entered, its tender used, budget not exhausted.
 */
export function isPromotionEligible(input: {
  readonly promotion: PricingPromotion;
  readonly cart: PricingCart;
  readonly atMs: number;
  readonly customer: PricingCustomer | null;
  readonly unlockedByCoupon: boolean;
  readonly payments: readonly CartPayment[];
  readonly pointsValue: (points: number) => number;
}): boolean {
  const { promotion, cart, customer } = input;
  if (!isPromotionLive(promotion, input.atMs)) return false;
  if (promotion.branchIds.length > 0 && !promotion.branchIds.includes(cart.branchId)) return false;
  if (promotion.channels.length > 0 && !promotion.channels.includes(cart.channel)) return false;
  const { eligibility } = promotion;
  const needsCustomer =
    eligibility.memberOnly ||
    eligibility.customerGroupIds.length > 0 ||
    eligibility.tierIds.length > 0;
  if (needsCustomer && customer === null) return false;
  if (
    eligibility.customerGroupIds.length > 0 &&
    (customer?.groupId == null || !eligibility.customerGroupIds.includes(customer.groupId))
  ) {
    return false;
  }
  if (
    eligibility.tierIds.length > 0 &&
    (customer?.tierId == null || !eligibility.tierIds.includes(customer.tierId))
  ) {
    return false;
  }
  if (promotion.couponOnly && !input.unlockedByCoupon) return false;
  if (promotion.tender && !tenderMatches(promotion.tender, input.payments, input.pointsValue)) {
    return false;
  }
  if (promotion.remainingUses != null && promotion.remainingUses <= 0) return false;
  if (promotion.remainingBudgetPaisa != null && promotion.remainingBudgetPaisa <= 0) return false;
  return true;
}

/** The most a promotion may give on this bill (null = no cap). */
export function promotionCap(promotion: PricingPromotion): number | null {
  const caps = [promotion.maxDiscountPerBillPaisa, promotion.remainingBudgetPaisa].filter(
    (cap): cap is number => cap != null,
  );
  return caps.length === 0 ? null : Math.max(0, Math.min(...caps));
}

/**
 * Tie-break between promotions giving the same saving (docs/07 §4.2): higher `priority`, then the
 * one that ends first (open-ended last), then the id so the order never depends on input order.
 */
export function comparePromotionRank(a: PricingPromotion, b: PricingPromotion): number {
  if (a.priority !== b.priority) return b.priority - a.priority;
  const endA = a.endsAt === null ? Number.POSITIVE_INFINITY : Date.parse(a.endsAt);
  const endB = b.endsAt === null ? Number.POSITIVE_INFINITY : Date.parse(b.endsAt);
  if (endA !== endB) return endA < endB ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

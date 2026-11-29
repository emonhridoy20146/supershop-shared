/**
 * The canonical inputs behind `pricing_hash`: every input that can change an amount, with
 * optional fields spelled out and order-free lists sorted, so the API, the web POS and the
 * desktop POS hash the same cart identically. Free text, approvals and balances (which only
 * change issues, not amounts) are left out.
 */
import { normalizeCouponCode } from "../schemas/promotions";
import { canonicalJson, sha256Hex } from "./hash";
import type {
  ManualDiscount,
  PricingCart,
  PricingCoupon,
  PricingCustomer,
  PricingItem,
  PricingPromotion,
  PricingRules,
  QuantityPrice,
} from "./types";

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sortedUnique = (values: readonly string[]) => [...new Set(values)].sort(byText);

function manual(discount: ManualDiscount | null | undefined) {
  if (!discount) return null;
  return discount.kind === "percent"
    ? { kind: "percent", percentBp: discount.percentBp }
    : { kind: "amount", amountPaisa: discount.amountPaisa };
}

function cartInput(cart: PricingCart) {
  return {
    branchId: cart.branchId,
    channel: cart.channel,
    at: new Date(Date.parse(cart.at)).toISOString(),
    customerId: cart.customerId ?? null,
    lines: cart.lines.map((line) => ({
      id: line.id,
      variantId: line.variantId,
      qtyMilli: line.qtyMilli,
      batchId: line.batchId ?? null,
      labelPricePaisa: line.labelPricePaisa ?? null,
      priceOverridePaisa: line.priceOverride?.pricePaisa ?? null,
      manualDiscount: manual(line.manualDiscount),
    })),
    charges: (cart.charges ?? []).map((charge) => ({
      id: charge.id,
      type: charge.type,
      amountPaisa: charge.amountPaisa,
      vatRateBp: charge.vatRateBp,
    })),
    couponCodes: sortedUnique((cart.couponCodes ?? []).map(normalizeCouponCode)),
    billDiscount: manual(cart.billDiscount),
    payments: (cart.payments ?? []).map((payment) =>
      payment.method === "points"
        ? { method: payment.method, points: payment.points }
        : {
            method: payment.method,
            amountPaisa: payment.amountPaisa,
            cardBin: payment.cardBin ?? null,
            campaignCode: payment.campaignCode ? normalizeCouponCode(payment.campaignCode) : null,
          },
    ),
    declinedRewardPromotionIds: sortedUnique(cart.declinedRewardPromotionIds ?? []),
  };
}

function breaks<T extends QuantityPrice>(
  entries: readonly T[] | undefined,
  key: (entry: T) => string,
) {
  return (entries ?? [])
    .map((entry) => ({
      key: key(entry),
      minQtyMilli: entry.minQtyMilli ?? 0,
      pricePaisa: entry.pricePaisa,
    }))
    .sort(
      (a, b) =>
        byText(a.key, b.key) || a.minQtyMilli - b.minQtyMilli || a.pricePaisa - b.pricePaisa,
    );
}

function itemInput(item: PricingItem, batchIds: ReadonlySet<string>) {
  return {
    variantId: item.variantId,
    productId: item.productId,
    categoryIds: sortedUnique(item.categoryIds),
    brandId: item.brandId,
    saleType: item.saleType,
    status: item.status,
    saleBlocked: Boolean(item.saleBlockedReason),
    vatRateBp: item.vatRateBp,
    vatExempt: item.vatExempt ?? false,
    basePricePaisa: item.basePricePaisa,
    zonePricePaisa: item.zonePricePaisa ?? null,
    branchPricePaisa: item.branchPricePaisa ?? null,
    mrpPaisa: item.mrpPaisa,
    governmentMaxPricePaisa: item.governmentMaxPricePaisa ?? null,
    tiers: breaks(item.tiers, () => ""),
    groupPrices: breaks(item.groupPrices, (entry) => entry.groupId),
    priceListPrices: breaks(item.priceListPrices, (entry) => entry.priceListId),
    promotionExcluded: item.promotionExcluded ?? false,
    discountRestricted: item.discountRestricted ?? false,
    pointsExcluded: item.pointsExcluded ?? false,
    purchaseLimitMilli: item.purchaseLimitMilli ?? null,
    batches: (item.batches ?? [])
      .filter((batch) => batchIds.has(batch.batchId))
      .map((batch) => ({
        batchId: batch.batchId,
        expiryDate: batch.expiryDate,
        mrpPaisa: batch.mrpPaisa,
        markdownPricePaisa: batch.markdownPricePaisa ?? null,
      }))
      .sort((a, b) => byText(a.batchId, b.batchId)),
  };
}

const targetKey = (target: { type: string; id: string }) => `${target.type}:${target.id}`;

function promotionInput(promotion: PricingPromotion) {
  return {
    id: promotion.id,
    config: promotion.config,
    startsAt: new Date(Date.parse(promotion.startsAt)).toISOString(),
    endsAt: promotion.endsAt === null ? null : new Date(Date.parse(promotion.endsAt)).toISOString(),
    schedule: promotion.schedule ?? null,
    priority: promotion.priority,
    branchIds: sortedUnique(promotion.branchIds),
    channels: sortedUnique(promotion.channels),
    appliesToAll: promotion.appliesToAll,
    targets: sortedUnique(promotion.targets.map(targetKey)),
    exclusions: sortedUnique(promotion.exclusions.map(targetKey)),
    eligibility: {
      memberOnly: promotion.eligibility.memberOnly,
      customerGroupIds: sortedUnique(promotion.eligibility.customerGroupIds),
      tierIds: sortedUnique(promotion.eligibility.tierIds),
    },
    couponOnly: promotion.couponOnly,
    tender: promotion.tender ?? null,
    maxDiscountPerBillPaisa: promotion.maxDiscountPerBillPaisa ?? null,
    remainingBudgetPaisa: promotion.remainingBudgetPaisa ?? null,
  };
}

function couponInput(coupon: PricingCoupon) {
  return {
    code: normalizeCouponCode(coupon.code),
    promotionId: coupon.promotionId,
    minBillPaisa: coupon.minBillPaisa,
  };
}

function customerInput(customer: PricingCustomer | null) {
  if (customer === null) return null;
  return {
    id: customer.id,
    groupId: customer.groupId,
    groupDiscountBp: customer.groupDiscountBp ?? null,
    tierId: customer.tierId ?? null,
    earnMultiplierBp: customer.earnMultiplierBp ?? null,
    priceListId: customer.priceListId ?? null,
  };
}

export const PRICING_ENGINE_VERSION = "1";

export function pricingHash(input: {
  readonly cart: PricingCart;
  readonly items: readonly PricingItem[];
  readonly promotions: readonly PricingPromotion[];
  readonly coupons: readonly PricingCoupon[];
  readonly customer: PricingCustomer | null;
  readonly rules: PricingRules;
}): string {
  const batchIds = new Set(
    input.cart.lines.flatMap((line) => (line.batchId ? [line.batchId] : [])),
  );
  const document = {
    engine: PRICING_ENGINE_VERSION,
    cart: cartInput(input.cart),
    items: input.items
      .map((item) => itemInput(item, batchIds))
      .sort((a, b) => byText(a.variantId, b.variantId)),
    promotions: input.promotions.map(promotionInput).sort((a, b) => byText(a.id, b.id)),
    coupons: input.coupons.map(couponInput).sort((a, b) => byText(a.code, b.code)),
    customer: customerInput(input.customer),
    rules: {
      vatRegistered: input.rules.vatRegistered,
      cashRoundingStepPaisa: input.rules.cashRoundingStepPaisa,
      loyalty: input.rules.loyalty
        ? {
            earnUnitPaisa: input.rules.loyalty.earnUnitPaisa,
            pointsPerUnit: input.rules.loyalty.pointsPerUnit,
            redeemValuePaisa: input.rules.loyalty.redeemValuePaisa,
            minRedeemPoints: input.rules.loyalty.minRedeemPoints,
          }
        : null,
    },
  };
  return sha256Hex(canonicalJson(document));
}

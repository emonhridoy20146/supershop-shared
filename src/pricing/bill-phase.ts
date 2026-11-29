/**
 * Bill-level discounts (docs/07 §4.3, PRC-04, PRC-05, PRC-07, PRC-14): calculated on the sum of
 * line totals after line promotions and spread over the lines with `allocate()` weighted by line
 * total, so every line carries its true net amount for VAT and returns.
 *
 * Order: the best non-stackable bill promotion (coupon and tender offers included), then every
 * stackable one by priority, then the cashier's manual bill discount. Each works on what the
 * previous ones left, so a line's net can never go below zero. Thresholds look at the line totals
 * before any bill discount.
 */
import { allocate, paisa, percentOf } from "../money";
import type { BillReward } from "../schemas/promotions";
import type { AddedPrice, ResolveAdded } from "./group";
import {
  comparePromotionRank,
  promotionCap,
  promotionCovers,
  type CompiledPromotion,
} from "./matching";
import type { PricingItem, RewardHint } from "./types";

export interface BillLine {
  readonly item: PricingItem;
  readonly lineTotalPaisa: number;
}

export interface BillGift {
  readonly promotion: CompiledPromotion;
  readonly variantId: string;
  readonly qtyMilli: number;
  readonly price: AddedPrice;
  readonly discountPaisa: number;
}

export interface BillApplied {
  readonly promotion: CompiledPromotion;
  readonly amountPaisa: number;
  /** Share of `amountPaisa` per line (same order as the lines). */
  readonly shares: readonly number[];
  readonly gift: BillGift | null;
}

interface Evaluation {
  readonly promotion: CompiledPromotion;
  readonly saving: number;
  readonly amountPaisa: number;
  readonly eligible: readonly number[];
  readonly gift: BillGift | null;
  readonly hint: RewardHint | null;
}

function tierFor(promotion: CompiledPromotion, thresholdPaisa: number): BillReward | null {
  const { config } = promotion.promotion;
  if (config.type !== "bill_discount") return null;
  let reward: BillReward | null = null;
  for (const tier of config.tiers) if (tier.minBillPaisa <= thresholdPaisa) reward = tier.reward;
  return reward;
}

function evaluate(
  promotion: CompiledPromotion,
  lines: readonly BillLine[],
  remaining: readonly number[],
  resolveAdded: ResolveAdded,
  declined: boolean,
): Evaluation | null {
  const eligible = lines.flatMap((line, index) =>
    promotionCovers(promotion, line.item) ? [index] : [],
  );
  const threshold = eligible.reduce((sum, index) => sum + (lines[index]?.lineTotalPaisa ?? 0), 0);
  const reward = tierFor(promotion, threshold);
  if (reward === null) return null;
  const base = eligible.reduce((sum, index) => sum + (remaining[index] ?? 0), 0);
  const cap = promotionCap(promotion.promotion);
  const capped = (amount: number) => (cap === null ? amount : Math.min(amount, cap));

  if (reward.kind === "free_item") {
    if (declined) return null;
    const price = resolveAdded(reward.variantId, reward.qtyMilli);
    if (
      price === null ||
      price.item.discountRestricted === true ||
      price.item.promotionExcluded === true
    ) {
      return {
        promotion,
        saving: 0,
        amountPaisa: 0,
        eligible,
        gift: null,
        hint: {
          promotionId: promotion.promotion.id,
          variantId: reward.variantId,
          qtyMilli: reward.qtyMilli,
        },
      };
    }
    const discountPaisa = capped(price.grossPaisa);
    return {
      promotion,
      saving: discountPaisa,
      amountPaisa: 0,
      eligible,
      gift: {
        promotion,
        variantId: reward.variantId,
        qtyMilli: reward.qtyMilli,
        price,
        discountPaisa,
      },
      hint: null,
    };
  }
  let amount =
    reward.kind === "percent"
      ? percentOf(paisa(base), reward.percentBp)
      : Math.min(reward.amountPaisa, base);
  if (reward.kind === "percent" && reward.maxDiscountPaisa !== null) {
    amount = Math.min(amount, reward.maxDiscountPaisa);
  }
  amount = Math.max(0, Math.min(capped(amount), base));
  return { promotion, saving: amount, amountPaisa: amount, eligible, gift: null, hint: null };
}

function isStackable(promotion: CompiledPromotion): boolean {
  const { config } = promotion.promotion;
  return config.type === "bill_discount" && config.stackable;
}

/** Spread `amount` over the lines by what is left of them; `remaining` is updated in place. */
export function spreadBillDiscount(
  amount: number,
  eligible: readonly number[],
  remaining: number[],
): number[] {
  const shares = remaining.map(() => 0);
  const weights = eligible.map((index) => remaining[index] ?? 0);
  if (amount <= 0 || weights.every((weight) => weight === 0)) return shares;
  const parts = allocate(paisa(amount), weights);
  eligible.forEach((index, at) => {
    const part = parts[at] ?? 0;
    shares[index] = part;
    remaining[index] = (remaining[index] ?? 0) - part;
  });
  return shares;
}

export function runBillPromotions(input: {
  readonly lines: readonly BillLine[];
  readonly promotions: readonly CompiledPromotion[];
  readonly resolveAdded: ResolveAdded;
  readonly declined: ReadonlySet<string>;
}): { applied: BillApplied[]; remaining: number[]; hints: RewardHint[] } {
  const { lines } = input;
  const remaining = lines.map((line) => line.lineTotalPaisa);
  const isDeclined = (promotion: CompiledPromotion) => input.declined.has(promotion.promotion.id);
  const hints: RewardHint[] = [];

  let exclusive: Evaluation | null = null;
  for (const promotion of input.promotions.filter((p) => !isStackable(p))) {
    const evaluation = evaluate(
      promotion,
      lines,
      remaining,
      input.resolveAdded,
      isDeclined(promotion),
    );
    if (evaluation?.hint) hints.push(evaluation.hint);
    if (!evaluation || evaluation.saving <= 0) continue;
    if (
      exclusive === null ||
      evaluation.saving > exclusive.saving ||
      (evaluation.saving === exclusive.saving &&
        comparePromotionRank(evaluation.promotion.promotion, exclusive.promotion.promotion) < 0)
    ) {
      exclusive = evaluation;
    }
  }
  const stackable = input.promotions
    .filter(isStackable)
    .sort((a, b) => comparePromotionRank(a.promotion, b.promotion));

  const applied: BillApplied[] = [];
  const apply = (evaluation: Evaluation) => {
    const shares = spreadBillDiscount(evaluation.amountPaisa, evaluation.eligible, remaining);
    applied.push({
      promotion: evaluation.promotion,
      amountPaisa: evaluation.amountPaisa,
      shares,
      gift: evaluation.gift,
    });
  };
  if (exclusive) apply(exclusive);
  for (const promotion of stackable) {
    const evaluation = evaluate(
      promotion,
      lines,
      remaining,
      input.resolveAdded,
      isDeclined(promotion),
    );
    if (evaluation?.hint) hints.push(evaluation.hint);
    if (evaluation && evaluation.saving > 0) apply(evaluation);
  }
  return { applied, remaining, hints };
}

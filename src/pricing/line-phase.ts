/**
 * Line promotions (docs/07 §4.1–§4.2, PRC-04, PRC-05, CUS-04): every line gets at most one
 * promotion — the one giving the largest saving, ties broken by priority, then the earliest end.
 *
 * 1. Each line's best single-line candidate (percentage, amount, special price, member discount).
 * 2. Group promotions (buy X get Y, multi-buy, mix and match, bundles) are taken greedily: the one
 *    that adds most over the single-line candidates of the lines it would take goes first, and
 *    those lines leave the pool. A group promotion is chosen only if it beats those candidates.
 * 3. Lines no group promotion took keep their best single-line candidate.
 * 4. A promotion's per-bill cap and remaining budget scale its discounts down.
 */
import { allocate, lineAmount, paisa, percentOf, type MilliQty } from "../money";
import {
  comparePromotionRank,
  promotionCap,
  promotionCovers,
  type CompiledPromotion,
} from "./matching";
import {
  evaluateGroupPromotion,
  type AddedReward,
  type GroupOutcome,
  type PoolLine,
  type ResolveAdded,
  type RewardSplit,
} from "./group";
import type { ResolvedPrice } from "./unit-price";
import type { CartLine, DiscountKind, PricingCustomer, PricingItem, RewardHint } from "./types";

export interface WorkLine {
  /** Position among the cart lines that could be priced. */
  readonly index: number;
  readonly cartLine: CartLine;
  readonly item: PricingItem;
  readonly qtyMilli: number;
  readonly batchId: string | null;
  readonly price: ResolvedPrice;
  readonly grossPaisa: number;
  /** May take automatic promotions and the member discount. */
  readonly promotable: boolean;
}

export interface LineAssignment {
  readonly promotion: CompiledPromotion | null;
  readonly kind: Exclude<DiscountKind, "manual"> | null;
  readonly discountPaisa: number;
  readonly reward: RewardSplit | null;
}

export interface AddedLine extends AddedReward {
  readonly promotion: CompiledPromotion;
}

export interface LinePhaseResult {
  readonly assignments: readonly LineAssignment[];
  readonly groups: readonly GroupOutcome[];
  readonly added: readonly AddedLine[];
  readonly hints: readonly RewardHint[];
}

interface Candidate {
  readonly promotion: CompiledPromotion | null;
  readonly saving: number;
}

const NONE: LineAssignment = { promotion: null, kind: null, discountPaisa: 0, reward: null };

/** What a single-line promotion saves on a line. */
export function lineSaving(promotion: CompiledPromotion, line: WorkLine): number {
  const { config } = promotion.promotion;
  const gross = line.grossPaisa;
  const qty = line.qtyMilli as MilliQty;
  switch (config.type) {
    case "percent":
      return percentOf(paisa(gross), config.percentBp);
    case "amount":
      return Math.min(gross, lineAmount(config.amountPaisa, qty));
    case "fixed_price":
      return Math.max(0, gross - lineAmount(config.pricePaisa, qty));
    default:
      return 0;
  }
}

/** Larger saving first; then priority and end date; a promotion beats the member discount. */
function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.saving !== b.saving) return b.saving - a.saving;
  if (a.promotion === null || b.promotion === null) {
    return a.promotion === b.promotion ? 0 : a.promotion === null ? 1 : -1;
  }
  return comparePromotionRank(a.promotion.promotion, b.promotion.promotion);
}

function bestSingleLine(
  line: WorkLine,
  linePromotions: readonly CompiledPromotion[],
  customer: PricingCustomer | null,
): Candidate | null {
  let best: Candidate | null = null;
  const consider = (candidate: Candidate) => {
    if (candidate.saving > 0 && (best === null || compareCandidates(candidate, best) < 0)) {
      best = candidate;
    }
  };
  for (const promotion of linePromotions) {
    if (promotionCovers(promotion, line.item)) {
      consider({ promotion, saving: lineSaving(promotion, line) });
    }
  }
  const memberBp = customer?.groupDiscountBp ?? 0;
  const pricedForMember =
    line.price.priceSource === "group" || line.price.priceSource === "price_list";
  if (memberBp > 0 && !pricedForMember) {
    consider({ promotion: null, saving: percentOf(paisa(line.grossPaisa), memberBp) });
  }
  return best;
}

function compareGroups(
  a: { outcome: GroupOutcome; gain: number },
  b: { outcome: GroupOutcome; gain: number },
): number {
  if (a.gain !== b.gain) return b.gain - a.gain;
  if (a.outcome.saving !== b.outcome.saving) return b.outcome.saving - a.outcome.saving;
  return comparePromotionRank(a.outcome.compiled.promotion, b.outcome.compiled.promotion);
}

function poolOf(lines: readonly WorkLine[]): PoolLine[] {
  return lines
    .filter((line) => line.promotable)
    .map((line) => ({
      index: line.index,
      item: line.item,
      unitPricePaisa: line.price.unitPricePaisa,
      qtyMilli: line.qtyMilli,
      grossPaisa: line.grossPaisa,
    }));
}

export function runLinePhase(input: {
  readonly lines: readonly WorkLine[];
  readonly linePromotions: readonly CompiledPromotion[];
  readonly groupPromotions: readonly CompiledPromotion[];
  readonly customer: PricingCustomer | null;
  readonly resolveAdded: ResolveAdded;
  readonly declined: ReadonlySet<string>;
}): LinePhaseResult {
  const { lines } = input;
  const baseline = lines.map((line) =>
    line.promotable ? bestSingleLine(line, input.linePromotions, input.customer) : null,
  );
  const baselineSaving = (index: number) => baseline[index]?.saving ?? 0;

  let available = poolOf(lines);
  let open = [...input.groupPromotions];
  const groups: GroupOutcome[] = [];
  for (;;) {
    let best: { outcome: GroupOutcome; gain: number } | null = null;
    for (const compiled of open) {
      const outcome = evaluateGroupPromotion(
        compiled,
        available,
        input.resolveAdded,
        input.declined.has(compiled.promotion.id),
      );
      if (!outcome || outcome.saving <= 0) continue;
      const gain = outcome.saving - outcome.claimed.reduce((sum, i) => sum + baselineSaving(i), 0);
      const candidate = { outcome, gain };
      if (best === null || compareGroups(candidate, best) < 0) best = candidate;
    }
    if (best === null || best.gain <= 0) break;
    const chosen = best.outcome;
    groups.push(chosen);
    const claimed = new Set(chosen.claimed);
    available = available.filter((line) => !claimed.has(line.index));
    open = open.filter((compiled) => compiled !== chosen.compiled);
  }

  const assignments: LineAssignment[] = lines.map(() => NONE);
  const takenByGroup = new Set<number>();
  for (const outcome of groups) {
    for (const index of outcome.claimed) {
      takenByGroup.add(index);
      assignments[index] = {
        promotion: outcome.compiled,
        kind: outcome.compiled.kind,
        discountPaisa: outcome.discounts.get(index) ?? 0,
        reward: outcome.rewards.get(index) ?? null,
      };
    }
  }
  const byPromotion = new Map<CompiledPromotion, number[]>();
  baseline.forEach((candidate, index) => {
    if (candidate === null || takenByGroup.has(index)) return;
    assignments[index] = {
      promotion: candidate.promotion,
      kind: candidate.promotion?.kind ?? "member",
      discountPaisa: candidate.saving,
      reward: null,
    };
    if (candidate.promotion) {
      const indices = byPromotion.get(candidate.promotion) ?? [];
      indices.push(index);
      byPromotion.set(candidate.promotion, indices);
    }
  });
  for (const [promotion, indices] of byPromotion) {
    const cap = promotionCap(promotion.promotion);
    const parts = indices.map((index) => assignments[index]?.discountPaisa ?? 0);
    const total = parts.reduce((sum, part) => sum + part, 0);
    if (cap === null || total <= cap) continue;
    const scaled = allocate(paisa(cap), parts);
    indices.forEach((index, at) => {
      const assignment = assignments[index] ?? NONE;
      assignments[index] = { ...assignment, discountPaisa: scaled[at] ?? 0 };
    });
  }

  const hints: RewardHint[] = groups.flatMap((outcome) => (outcome.hint ? [outcome.hint] : []));
  for (const compiled of open) {
    const outcome = evaluateGroupPromotion(
      compiled,
      available,
      input.resolveAdded,
      input.declined.has(compiled.promotion.id),
    );
    if (outcome?.hint && outcome.saving === 0) hints.push(outcome.hint);
  }

  return {
    assignments,
    groups,
    added: groups.flatMap((outcome) =>
      outcome.added.map((added) => ({ ...added, promotion: outcome.compiled })),
    ),
    hints,
  };
}

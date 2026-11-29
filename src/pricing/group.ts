/**
 * Promotions that combine units across lines: buy X get Y, N for a set price, mix and match,
 * bundle price (PRC-04, PRC-13). Each evaluation looks at one promotion on the lines still free
 * of other group promotions and says what it would give; the engine picks among them.
 *
 * Units are taken in a fixed order so the result never depends on the order of the input:
 * - the items that make a set, a bundle or the "buy" part are the most expensive ones (the
 *   customer gets the largest saving the promotion allows);
 * - free or reduced "reward" units are the cheapest ones (the usual retail rule).
 * Ties keep the cart order.
 */
import { allocate, lineAmount, paisa, percentOf, type MilliQty, type Paisa } from "../money";
import type { MixAndMatchReward, PromotionConfig } from "../schemas/promotions";
import {
  compileTargets,
  matchesTargets,
  promotionCap,
  promotionCovers,
  promotionCoversTargets,
  type CompiledPromotion,
  type TargetSet,
} from "./matching";
import type { PriceSource, PricingItem, RewardHint } from "./types";

export interface PoolLine {
  readonly index: number;
  readonly item: PricingItem;
  readonly unitPricePaisa: number;
  readonly qtyMilli: number;
  readonly grossPaisa: number;
}

export interface RewardSplit {
  readonly qtyMilli: number;
  readonly grossPaisa: number;
  readonly discountPaisa: number;
}

export interface AddedPrice {
  readonly item: PricingItem;
  readonly listUnitPricePaisa: number;
  readonly unitPricePaisa: number;
  readonly priceSource: PriceSource;
  readonly mrpPaisa: number | null;
  readonly grossPaisa: number;
}

export interface AddedReward {
  readonly variantId: string;
  readonly qtyMilli: number;
  readonly price: AddedPrice;
  readonly discountPaisa: number;
}

export interface GroupOutcome {
  readonly compiled: CompiledPromotion;
  readonly saving: number;
  readonly applications: number;
  /** Lines the promotion takes (no other line promotion applies to them). */
  readonly claimed: readonly number[];
  /** Discount on the line as a whole (set and bundle prices, percentage of a set). */
  readonly discounts: ReadonlyMap<number, number>;
  /** Units split off as their own reward line (free or part-price). */
  readonly rewards: ReadonlyMap<number, RewardSplit>;
  readonly added: readonly AddedReward[];
  readonly hint: RewardHint | null;
}

export type ResolveAdded = (variantId: string, qtyMilli: number) => AddedPrice | null;

/** Value of part of a line; the whole line is worth exactly its gross. */
export function valueOf(line: PoolLine, qtyMilli: number): number {
  if (qtyMilli >= line.qtyMilli) return line.grossPaisa;
  return Math.min(line.grossPaisa, lineAmount(paisa(line.unitPricePaisa), qtyMilli as MilliQty));
}

const byPriceDesc = (a: PoolLine, b: PoolLine) =>
  b.unitPricePaisa - a.unitPricePaisa || a.index - b.index;
const byPriceAsc = (a: PoolLine, b: PoolLine) =>
  a.unitPricePaisa - b.unitPricePaisa || a.index - b.index;

type Taken = Map<number, number>;

/** Takes `need` milli-units from the lines in order, or nothing when they hold too little. */
function take(sorted: readonly PoolLine[], need: number, remaining: Taken): Taken | null {
  const taken: Taken = new Map();
  let left = need;
  for (const line of sorted) {
    if (left === 0) break;
    const available = remaining.get(line.index) ?? 0;
    if (available <= 0) continue;
    const part = Math.min(available, left);
    taken.set(line.index, part);
    left -= part;
  }
  if (left > 0) return null;
  for (const [index, part] of taken) remaining.set(index, (remaining.get(index) ?? 0) - part);
  return taken;
}

function restore(taken: Taken, remaining: Taken): void {
  for (const [index, part] of taken) remaining.set(index, (remaining.get(index) ?? 0) + part);
}

function merge(into: Taken, from: Taken): void {
  for (const [index, part] of from) into.set(index, (into.get(index) ?? 0) + part);
}

function remainingOf(lines: readonly PoolLine[]): Taken {
  return new Map(lines.map((line) => [line.index, line.qtyMilli]));
}

/** A target list naming exactly one variant: that variant (for "add one more" hints). */
function singleVariant(targets: TargetSet): string | null {
  if (targets.products.size + targets.categories.size + targets.brands.size > 0) return null;
  return targets.variants.size === 1 ? ([...targets.variants][0] ?? null) : null;
}

interface RawOutcome {
  applications: number;
  claimed: Set<number>;
  discounts: Map<number, number>;
  rewards: Map<number, RewardSplit>;
  added: AddedReward[];
  hint: RewardHint | null;
}

/** Applies the promotion's per-bill cap and remaining budget by scaling every part down. */
function finish(compiled: CompiledPromotion, raw: RawOutcome): GroupOutcome {
  const discountKeys = [...raw.discounts.keys()].sort((a, b) => a - b);
  const rewardKeys = [...raw.rewards.keys()].sort((a, b) => a - b);
  const parts = [
    ...discountKeys.map((key) => raw.discounts.get(key) ?? 0),
    ...rewardKeys.map((key) => raw.rewards.get(key)?.discountPaisa ?? 0),
    ...raw.added.map((added) => added.discountPaisa),
  ];
  let saving = parts.reduce((sum, part) => sum + part, 0);
  const cap = promotionCap(compiled.promotion);
  if (cap !== null && saving > cap) {
    const scaled = allocate(paisa(cap), parts);
    let at = 0;
    for (const key of discountKeys) raw.discounts.set(key, scaled[at++] ?? 0);
    for (const key of rewardKeys) {
      const reward = raw.rewards.get(key);
      if (reward) raw.rewards.set(key, { ...reward, discountPaisa: scaled[at] ?? 0 });
      at += 1;
    }
    raw.added = raw.added.map((added) => ({ ...added, discountPaisa: scaled[at++] ?? 0 }));
    saving = cap;
  }
  return {
    compiled,
    saving,
    applications: raw.applications,
    claimed: [...raw.claimed].sort((a, b) => a - b),
    discounts: raw.discounts,
    rewards: raw.rewards,
    added: raw.added,
    hint: raw.hint,
  };
}

function emptyRaw(): RawOutcome {
  return {
    applications: 0,
    claimed: new Set(),
    discounts: new Map(),
    rewards: new Map(),
    added: [],
    hint: null,
  };
}

function evaluateBuyXGetY(
  compiled: CompiledPromotion,
  config: Extract<PromotionConfig, { type: "buy_x_get_y" }>,
  lines: readonly PoolLine[],
  resolveAdded: ResolveAdded,
  declined: boolean,
): GroupOutcome | null {
  const buyPool = lines.filter((line) => promotionCovers(compiled, line.item));
  const rewardTargets =
    config.rewardTargets.length > 0 ? compileTargets(config.rewardTargets) : null;
  const rewardPool = rewardTargets
    ? lines.filter((line) => promotionCoversTargets(compiled, rewardTargets, line.item))
    : buyPool;
  if (buyPool.length === 0) return null;
  const remaining = remainingOf(lines);
  const buySorted = [...buyPool].sort(byPriceDesc);
  const rewardSorted = [...rewardPool].sort(byPriceAsc);
  const max = config.maxApplications ?? Number.POSITIVE_INFINITY;
  const raw = emptyRaw();
  const buyTaken: Taken = new Map();
  const rewardTaken: Taken = new Map();
  while (raw.applications < max) {
    const bought = take(buySorted, config.buyQtyMilli, remaining);
    if (!bought) break;
    const rewarded = take(rewardSorted, config.getQtyMilli, remaining);
    if (!rewarded) {
      restore(bought, remaining);
      break;
    }
    merge(buyTaken, bought);
    merge(rewardTaken, rewarded);
    raw.applications += 1;
  }

  // Rounds the customer has bought for but whose reward is not in the cart.
  const extraBuy: Taken = new Map();
  let extra = 0;
  while (raw.applications + extra < max) {
    const bought = take(buySorted, config.buyQtyMilli, remaining);
    if (!bought) break;
    merge(extraBuy, bought);
    extra += 1;
  }
  if (extra > 0 && !declined) {
    const qtyMilli = extra * config.getQtyMilli;
    const variantId = config.autoAddRewardVariantId;
    const price = variantId === null ? null : resolveAdded(variantId, qtyMilli);
    const addable =
      price !== null &&
      price.item.promotionExcluded !== true &&
      price.item.discountRestricted !== true &&
      !matchesTargets(price.item, compiled.exclusions);
    if (variantId !== null && price !== null && addable) {
      raw.added.push({
        variantId,
        qtyMilli,
        price,
        discountPaisa: percentOf(paisa(price.grossPaisa), config.rewardPercentBp),
      });
      merge(buyTaken, extraBuy);
      raw.applications += extra;
    } else {
      raw.hint = {
        promotionId: compiled.promotion.id,
        variantId: variantId ?? singleVariant(rewardTargets ?? compiled.targets),
        qtyMilli,
      };
    }
  }
  if (raw.applications === 0) {
    return raw.hint ? finish(compiled, raw) : null;
  }
  const byIndex = new Map(lines.map((line) => [line.index, line]));
  for (const [index, qtyMilli] of [...rewardTaken].sort((a, b) => a[0] - b[0])) {
    const line = byIndex.get(index);
    if (!line) continue;
    const grossPaisa = valueOf(line, qtyMilli);
    raw.rewards.set(index, {
      qtyMilli,
      grossPaisa,
      discountPaisa: percentOf(paisa(grossPaisa), config.rewardPercentBp),
    });
  }
  for (const index of [...buyTaken.keys(), ...rewardTaken.keys()]) raw.claimed.add(index);
  return finish(compiled, raw);
}

function evaluateSets(
  compiled: CompiledPromotion,
  setQtyMilli: number,
  maxApplications: number | null,
  reward: MixAndMatchReward,
  lines: readonly PoolLine[],
): GroupOutcome | null {
  const pool = lines.filter((line) => promotionCovers(compiled, line.item)).sort(byPriceDesc);
  const total = pool.reduce((sum, line) => sum + line.qtyMilli, 0);
  const sets = Math.min(
    Math.floor(total / setQtyMilli),
    maxApplications ?? Number.POSITIVE_INFINITY,
  );
  if (sets === 0) return null;

  // The most expensive units, in order, as segments [start, start + qty) of one long row.
  const segments: { line: PoolLine; start: number; qtyMilli: number }[] = [];
  let need = sets * setQtyMilli;
  let offset = 0;
  for (const line of pool) {
    if (need === 0) break;
    const part = Math.min(line.qtyMilli, need);
    segments.push({ line, start: offset, qtyMilli: part });
    offset += part;
    need -= part;
  }
  const raw = emptyRaw();
  raw.applications = sets;
  for (const segment of segments) raw.claimed.add(segment.line.index);

  if (reward.kind === "cheapest_free") {
    const paid = setQtyMilli - reward.freeQtyMilli;
    for (const segment of segments) {
      let free = 0;
      for (let set = 0; set < sets; set += 1) {
        const from = set * setQtyMilli + paid;
        const to = (set + 1) * setQtyMilli;
        free += Math.max(
          0,
          Math.min(to, segment.start + segment.qtyMilli) - Math.max(from, segment.start),
        );
      }
      if (free === 0) continue;
      const existing = raw.rewards.get(segment.line.index);
      const qtyMilli = (existing?.qtyMilli ?? 0) + free;
      const grossPaisa = valueOf(segment.line, qtyMilli);
      raw.rewards.set(segment.line.index, { qtyMilli, grossPaisa, discountPaisa: grossPaisa });
    }
    return finish(compiled, raw);
  }

  const values = segments.map((segment) => valueOf(segment.line, segment.qtyMilli));
  const value = values.reduce((sum, part) => sum + part, 0);
  const discount =
    reward.kind === "set_price"
      ? value - sets * reward.pricePaisa
      : percentOf(paisa(value), reward.percentBp);
  if (discount <= 0) return null;
  const parts = allocate(paisa(discount), values);
  segments.forEach((segment, at) => {
    raw.discounts.set(segment.line.index, parts[at] ?? 0);
  });
  return finish(compiled, raw);
}

function evaluateBundle(
  compiled: CompiledPromotion,
  config: Extract<PromotionConfig, { type: "bundle_price" }>,
  lines: readonly PoolLine[],
): GroupOutcome | null {
  const components = config.components.map((component) => {
    const targets = compileTargets([component.target]);
    return {
      qtyMilli: component.qtyMilli,
      pool: lines
        .filter((line) => promotionCoversTargets(compiled, targets, line.item))
        .sort(byPriceDesc),
    };
  });
  let upper = Math.min(
    ...components.map((component) =>
      Math.floor(component.pool.reduce((sum, line) => sum + line.qtyMilli, 0) / component.qtyMilli),
    ),
  );
  upper = Math.min(upper, config.maxApplications ?? Number.POSITIVE_INFINITY);
  for (let sets = upper; sets >= 1; sets -= 1) {
    const remaining = remainingOf(lines);
    const selected: Taken = new Map();
    const complete = components.every((component) => {
      const taken = take(component.pool, sets * component.qtyMilli, remaining);
      if (taken) merge(selected, taken);
      return taken !== null;
    });
    if (!complete) continue;
    const byIndex = new Map(lines.map((line) => [line.index, line]));
    const entries = [...selected].sort((a, b) => a[0] - b[0]);
    const values = entries.map(([index, qtyMilli]) => {
      const line = byIndex.get(index);
      return line ? valueOf(line, qtyMilli) : 0;
    });
    const discount = values.reduce((sum, part) => sum + part, 0) - sets * config.pricePaisa;
    if (discount <= 0) return null;
    const raw = emptyRaw();
    raw.applications = sets;
    const parts: Paisa[] = allocate(paisa(discount), values);
    entries.forEach(([index], at) => {
      raw.claimed.add(index);
      raw.discounts.set(index, parts[at] ?? 0);
    });
    return finish(compiled, raw);
  }
  return null;
}

/** What one group promotion would give on these lines (null: nothing). */
export function evaluateGroupPromotion(
  compiled: CompiledPromotion,
  lines: readonly PoolLine[],
  resolveAdded: ResolveAdded,
  declined: boolean,
): GroupOutcome | null {
  const { config } = compiled.promotion;
  switch (config.type) {
    case "buy_x_get_y":
      return evaluateBuyXGetY(compiled, config, lines, resolveAdded, declined);
    case "multi_buy":
      return evaluateSets(
        compiled,
        config.qtyMilli,
        config.maxApplications,
        { kind: "set_price", pricePaisa: config.pricePaisa },
        lines,
      );
    case "mix_and_match":
      return evaluateSets(compiled, config.qtyMilli, config.maxApplications, config.reward, lines);
    case "bundle_price":
      return evaluateBundle(compiled, config, lines);
    default:
      return null;
  }
}

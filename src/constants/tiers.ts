/**
 * Zod-free constants of `schemas/tiers.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/tiers.ts` re-exports them.
 */
import { addMonths } from "../dates";
import type { CurrentTier, TierChangeReason, TierDecision, TierLike } from "../schemas/tiers";

/** ×1 … ×5 in basis points of the normal earn rate. */
export const MIN_EARN_MULTIPLIER_BP = 10_000;

export const MAX_EARN_MULTIPLIER_BP = 50_000;

export const TIER_CHANGE_REASONS = [
  "upgrade",
  "downgrade",
  "renewal",
  "manual",
  "tier_closed",
] as const;

export const TIER_CHANGE_REASON_LABELS: Readonly<Record<TierChangeReason, string>> = {
  upgrade: "Reached a higher tier",
  downgrade: "Spend fell below the tier when it ran out",
  renewal: "Kept the tier for another period",
  manual: "Set by staff",
  tier_closed: "The tier was closed",
};

/**
 * MKT-01 rules: the best active tier whose minimum the spend reaches is the qualifying tier.
 * Upgrades apply at once; the same tier renews for another `validityMonths`; a lower qualifying
 * tier applies only once the current one has run out (`today` after `validUntil`). A closed tier
 * is left at once for the qualifying one.
 */
export function evaluateTier(
  tiers: readonly TierLike[],
  spendPaisa: number,
  current: CurrentTier | null,
  today: string,
  validityMonths: number,
): TierDecision {
  const qualifying =
    [...tiers]
      .filter((tier) => tier.isActive && spendPaisa >= tier.minSpendPaisa)
      .sort((a, b) => b.rank - a.rank)[0] ?? null;
  const until = addMonths(today, validityMonths);
  const held = current ? tiers.find((tier) => tier.id === current.tierId) : undefined;
  if (!current || !held) {
    return qualifying
      ? { tierId: qualifying.id, validUntil: until, change: "upgrade" }
      : { tierId: null, validUntil: null, change: null };
  }
  if (!held.isActive) {
    return {
      tierId: qualifying?.id ?? null,
      validUntil: qualifying ? until : null,
      change: "tier_closed",
    };
  }
  if (qualifying && qualifying.rank > held.rank) {
    return { tierId: qualifying.id, validUntil: until, change: "upgrade" };
  }
  if (qualifying && qualifying.id === held.id) {
    return until > current.validUntil
      ? { tierId: held.id, validUntil: until, change: "renewal" }
      : { tierId: held.id, validUntil: current.validUntil, change: null };
  }
  if (today > current.validUntil) {
    return {
      tierId: qualifying?.id ?? null,
      validUntil: qualifying ? until : null,
      change: "downgrade",
    };
  }
  return { tierId: held.id, validUntil: current.validUntil, change: null };
}

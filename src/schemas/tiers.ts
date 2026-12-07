/**
 * MKT-01 (task 7.6, D-168): membership tiers by qualifying spend, with an earn multiplier, tier
 * pricing (promotions limited to a tier, PRC eligibility `tierIds`) and upgrade/downgrade rules.
 */
import { z } from "zod";
import { addMonths } from "../dates";
import {
  activeFilterSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";

/** ×1 … ×5 in basis points of the normal earn rate. */
export const MIN_EARN_MULTIPLIER_BP = 10_000;
export const MAX_EARN_MULTIPLIER_BP = 50_000;

export const tierBodySchema = z.strictObject({
  name: textSchema(40),
  /** 1 = the entry tier; higher ranks are better tiers. */
  rank: z.int().min(1).max(20),
  /** Spend over the qualifying window that earns the tier (paisa). */
  minSpendPaisa: z.int().min(0).max(1_000_000_000_00),
  earnMultiplierBp: z.int().min(MIN_EARN_MULTIPLIER_BP).max(MAX_EARN_MULTIPLIER_BP).default(10_000),
  benefits: nullableTextSchema(1000).default(null),
  isActive: z.boolean().default(true),
});
export const createTierBodySchema = tierBodySchema.extend({ id: idSchema });

export const tierListQuerySchema = listQuerySchema({
  sort: ["rank", "name"],
  defaultSort: "rank",
  filters: { active: activeFilterSchema },
});

export interface TierDto {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
  readonly minSpendPaisa: number;
  readonly earnMultiplierBp: number;
  readonly benefits: string | null;
  readonly isActive: boolean;
  /** Customers in the tier now. */
  readonly members: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const TIER_CHANGE_REASONS = [
  "upgrade",
  "downgrade",
  "renewal",
  "manual",
  "tier_closed",
] as const;
export type TierChangeReason = (typeof TIER_CHANGE_REASONS)[number];
export const TIER_CHANGE_REASON_LABELS: Readonly<Record<TierChangeReason, string>> = {
  upgrade: "Reached a higher tier",
  downgrade: "Spend fell below the tier when it ran out",
  renewal: "Kept the tier for another period",
  manual: "Set by staff",
  tier_closed: "The tier was closed",
};

/** Staff set a customer's tier by hand (kept until `validUntil`, then evaluated again). */
export const setCustomerTierBodySchema = z.strictObject({
  tierId: idSchema.nullable(),
  validUntil: z.iso.date(),
  reason: textSchema(300),
});

export interface CustomerTierDto {
  readonly customerId: string;
  readonly tier: { readonly id: string; readonly name: string; readonly rank: number } | null;
  readonly since: string | null;
  readonly validUntil: string | null;
  readonly qualifyingSpendPaisa: number;
  /** The next tier up and what is still to spend for it. */
  readonly next: {
    readonly id: string;
    readonly name: string;
    readonly spendNeededPaisa: number;
  } | null;
  readonly history: readonly {
    readonly from: { readonly id: string; readonly name: string } | null;
    readonly to: { readonly id: string; readonly name: string } | null;
    readonly reason: TierChangeReason;
    readonly spendPaisa: number;
    readonly note: string | null;
    readonly at: string;
  }[];
}

export interface TierLike {
  readonly id: string;
  readonly rank: number;
  readonly minSpendPaisa: number;
  readonly isActive: boolean;
}

export interface CurrentTier {
  readonly tierId: string;
  readonly validUntil: string;
}

export interface TierDecision {
  readonly tierId: string | null;
  readonly validUntil: string | null;
  readonly change: TierChangeReason | null;
}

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

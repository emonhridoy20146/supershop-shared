/**
 * MKT-01 (task 7.6, D-168): membership tiers by qualifying spend, with an earn multiplier, tier
 * pricing (promotions limited to a tier, PRC eligibility `tierIds`) and upgrade/downgrade rules.
 */
import { z } from "zod";

import {
  activeFilterSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import {
  MAX_EARN_MULTIPLIER_BP,
  MIN_EARN_MULTIPLIER_BP,
  type TIER_CHANGE_REASONS,
} from "../constants/tiers";
export {
  MAX_EARN_MULTIPLIER_BP,
  MIN_EARN_MULTIPLIER_BP,
  TIER_CHANGE_REASONS,
  TIER_CHANGE_REASON_LABELS,
  evaluateTier,
} from "../constants/tiers";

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
export type TierChangeReason = (typeof TIER_CHANGE_REASONS)[number];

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

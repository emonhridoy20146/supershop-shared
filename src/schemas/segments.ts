/**
 * MKT-02 (task 7.6, D-168): customer segments built from rules — RFM, category affinity, last
 * visit, area, credit status, tier, group, home branch, points — refreshed into a member list.
 * MKT-08: targeted coupons, one personal coupon per member of a segment.
 */
import { z } from "zod";
import { paisa } from "../money";
import { CREDIT_ACCOUNT_STATUSES } from "./customers";
import {
  activeFilterSchema,
  idSchema,
  instantSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";

/** Credit status a segment can pick: no account, an account by its status, or overdue. */
export const SEGMENT_CREDIT_STATES = ["none", ...CREDIT_ACCOUNT_STATUSES, "overdue"] as const;
export type SegmentCreditState = (typeof SEGMENT_CREDIT_STATES)[number];

const days = z.int().min(1).max(3650);
const score = z.int().min(1).max(5);
const ids = z.array(idSchema).min(1).max(200);

export const segmentConditionSchema = z.discriminatedUnion("type", [
  /** Last visit (last completed sale) within / not within N days; "not within" includes never. */
  z.strictObject({ type: z.literal("last_visit"), within: z.boolean(), days }),
  /** Bills in the last N days. */
  z
    .strictObject({
      type: z.literal("frequency"),
      days,
      minBills: z.int().min(0).max(100_000).nullable().default(null),
      maxBills: z.int().min(0).max(100_000).nullable().default(null),
    })
    .refine((c) => c.minBills !== null || c.maxBills !== null, {
      error: "Give a minimum or maximum",
    }),
  /** Spend (sales less returns) in the last N days. */
  z
    .strictObject({
      type: z.literal("spend"),
      days,
      minPaisa: nonNegativePaisaSchema.nullable().default(null),
      maxPaisa: nonNegativePaisaSchema.nullable().default(null),
    })
    .refine((c) => c.minPaisa !== null || c.maxPaisa !== null, {
      error: "Give a minimum or maximum",
    }),
  /**
   * RFM scores 1–5 (5 = best: most recent, most often, most spend) by quintile over customers who
   * bought in `loyalty.rfmWindowDays`. Each range is inclusive.
   */
  z
    .strictObject({
      type: z.literal("rfm"),
      recency: z.tuple([score, score]).default([1, 5]),
      frequency: z.tuple([score, score]).default([1, 5]),
      monetary: z.tuple([score, score]).default([1, 5]),
    })
    .refine((c) => [c.recency, c.frequency, c.monetary].every(([lo, hi]) => lo <= hi), {
      error: "Each range must run from low to high",
    }),
  /** Bought in these categories (or their sub-categories) for at least `minSpendPaisa` in N days. */
  z.strictObject({
    type: z.literal("category_affinity"),
    categoryIds: ids,
    days,
    minSpendPaisa: nonNegativePaisaSchema.default(paisa(0)),
  }),
  /** A saved address in one of these areas (matched without case). */
  z.strictObject({
    type: z.literal("area"),
    areas: z.array(z.string().trim().min(1).max(80)).min(1).max(100),
  }),
  z.strictObject({
    type: z.literal("credit_status"),
    states: z.array(z.enum(SEGMENT_CREDIT_STATES)).min(1),
  }),
  /** In one of these tiers; `includeNone` adds customers without a tier. */
  z.strictObject({
    type: z.literal("tier"),
    tierIds: z.array(idSchema).max(20).default([]),
    includeNone: z.boolean().default(false),
  }),
  z.strictObject({ type: z.literal("customer_group"), groupIds: ids }),
  z.strictObject({ type: z.literal("home_branch"), branchIds: ids }),
  z
    .strictObject({
      type: z.literal("points_balance"),
      min: z.int().min(0).nullable().default(null),
      max: z.int().min(0).nullable().default(null),
    })
    .refine((c) => c.min !== null || c.max !== null, { error: "Give a minimum or maximum" }),
  /** Customers created in the last N days. */
  z.strictObject({ type: z.literal("joined_within"), days }),
]);
export type SegmentCondition = z.output<typeof segmentConditionSchema>;
export type SegmentConditionType = SegmentCondition["type"];

export const SEGMENT_CONDITION_LABELS: Readonly<Record<SegmentConditionType, string>> = {
  last_visit: "Last visit",
  frequency: "Number of bills",
  spend: "Spend",
  rfm: "RFM score",
  category_affinity: "Bought from categories",
  area: "Area",
  credit_status: "Credit status",
  tier: "Membership tier",
  customer_group: "Customer group",
  home_branch: "Home branch",
  points_balance: "Points balance",
  joined_within: "New customers",
};

export const segmentRulesSchema = z.strictObject({
  /** `all`: every condition must hold; `any`: one is enough. */
  match: z.enum(["all", "any"]).default("all"),
  conditions: z.array(segmentConditionSchema).max(20).default([]),
  /** Only customers who allow marketing messages (CUS-07). */
  marketingConsentOnly: z.boolean().default(false),
});
export type SegmentRules = z.output<typeof segmentRulesSchema>;

/** Common RFM groups, to fill an `rfm` condition. */
export const RFM_PRESETS = {
  champions: { label: "Champions", recency: [4, 5], frequency: [4, 5], monetary: [4, 5] },
  loyal: { label: "Loyal", recency: [3, 5], frequency: [4, 5], monetary: [3, 5] },
  promising: { label: "New and promising", recency: [4, 5], frequency: [1, 2], monetary: [1, 5] },
  at_risk: { label: "At risk", recency: [1, 2], frequency: [3, 5], monetary: [3, 5] },
  hibernating: { label: "Hibernating", recency: [1, 2], frequency: [1, 2], monetary: [1, 5] },
} as const satisfies Record<
  string,
  {
    label: string;
    recency: readonly [number, number];
    frequency: readonly [number, number];
    monetary: readonly [number, number];
  }
>;

const segmentShape = {
  name: textSchema(80),
  description: nullableTextSchema(500).default(null),
  /** Dynamic: members follow the rules (refreshed each night and on demand). Static: a fixed list. */
  isDynamic: z.boolean().default(true),
  rules: segmentRulesSchema.default({ match: "all", conditions: [], marketingConsentOnly: false }),
  isActive: z.boolean().default(true),
};
const DYNAMIC_NEEDS_RULES = {
  error: "A dynamic segment needs at least one condition",
  path: ["rules", "conditions"],
};
const hasRules = (body: { isDynamic: boolean; rules: SegmentRules }) =>
  !body.isDynamic || body.rules.conditions.length > 0;

export const segmentBodySchema = z.strictObject(segmentShape).refine(hasRules, DYNAMIC_NEEDS_RULES);
export const createSegmentBodySchema = z
  .strictObject({ id: idSchema, ...segmentShape })
  .refine(hasRules, DYNAMIC_NEEDS_RULES);

export const segmentListQuerySchema = listQuerySchema({
  sort: ["name", "members", "refreshedAt"],
  defaultSort: "name",
  filters: { active: activeFilterSchema, q: z.string().trim().max(80).optional() },
});

export const segmentPreviewBodySchema = z.strictObject({ rules: segmentRulesSchema });

/** Static segments: add or remove customers by hand. */
export const segmentMembersBodySchema = z.strictObject({
  action: z.enum(["add", "remove"]),
  customerIds: z.array(idSchema).min(1).max(1000),
});

export const segmentMemberQuerySchema = listQuerySchema({
  sort: ["name", "addedAt"],
  defaultSort: "name",
  filters: { q: z.string().trim().max(80).optional() },
});

export interface SegmentDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly isDynamic: boolean;
  readonly rules: SegmentRules;
  readonly isActive: boolean;
  readonly members: number;
  readonly refreshedAt: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SegmentMemberDto {
  readonly customerId: string;
  readonly code: string;
  readonly name: string;
  /** Masked without `customer.view_details`. */
  readonly phone: string | null;
  readonly tier: { readonly id: string; readonly name: string } | null;
  readonly lastVisitAt: string | null;
  readonly addedAt: string;
}

export interface SegmentPreviewDto {
  readonly count: number;
  /** Up to 20 members, for a look. */
  readonly sample: readonly SegmentMemberDto[];
}

/** MKT-08: one personal coupon per member, for a promotion that takes coupons. */
export const segmentCouponsBodySchema = z
  .strictObject({
    /** Client id of the batch: sending the same batch again issues nothing new. */
    batchId: idSchema,
    promotionId: idSchema,
    /** Codes are `<prefix>-<8 characters>`. */
    prefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,10}$/, { error: "Use 2–10 letters or digits" }),
    maxUsesPerCoupon: z.int().min(1).max(100).default(1),
    minBillPaisa: nonNegativePaisaSchema.default(paisa(0)),
    validFrom: instantSchema.nullable().default(null),
    validTo: instantSchema,
  })
  .refine(
    (body) => body.validFrom === null || Date.parse(body.validTo) > Date.parse(body.validFrom),
    {
      error: "The coupons must stop being valid after they start",
      path: ["validTo"],
    },
  );

export interface SegmentCouponsResultDto {
  readonly batchId: string;
  readonly promotionId: string;
  readonly issued: number;
  /** Members who already had a coupon from this batch. */
  readonly skipped: number;
}

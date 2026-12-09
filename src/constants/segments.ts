/**
 * Zod-free constants of `schemas/segments.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/segments.ts` re-exports them.
 */
import { CREDIT_ACCOUNT_STATUSES } from "./customers";
import type { SegmentConditionType } from "../schemas/segments";

/** Credit status a segment can pick: no account, an account by its status, or overdue. */
export const SEGMENT_CREDIT_STATES = ["none", ...CREDIT_ACCOUNT_STATUSES, "overdue"] as const;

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

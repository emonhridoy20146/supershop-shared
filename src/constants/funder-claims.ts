/**
 * Zod-free constants of `schemas/funder-claims.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/funder-claims.ts` re-exports them.
 */
import type { FunderClaimLineSource, FunderClaimStatus } from "../schemas/funder-claims";

/** Who pays: every funding source except the shop itself. */
export const FUNDER_CLAIM_SOURCES = ["supplier", "brand", "bank", "mfs"] as const;

export const FUNDER_CLAIM_STATUSES = ["open", "settled", "closed"] as const;

export const FUNDER_CLAIM_STATUS_LABELS: Record<FunderClaimStatus, string> = {
  open: "Open",
  settled: "Settled",
  closed: "Closed",
};

/** What a claim line comes from; returns and refunds are negative. */
export const FUNDER_CLAIM_LINE_SOURCES = [
  "sale_promotion",
  "return_promotion",
  "bank_points",
  "bank_points_refund",
] as const;

export const FUNDER_CLAIM_LINE_SOURCE_LABELS: Record<FunderClaimLineSource, string> = {
  sale_promotion: "Funded discount",
  return_promotion: "Returned: funded discount given back",
  bank_points: "Reward points redeemed",
  bank_points_refund: "Returned: reward points given back",
};

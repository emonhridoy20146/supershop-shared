/**
 * Zod-free constants of `schemas/order-problems.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/order-problems.ts` re-exports them.
 */
import type {
  OrderProblemKind,
  OrderProblemRefundState,
  OrderProblemRemedy,
  OrderProblemStatus,
} from "../schemas/order-problems";

export const ORDER_PROBLEM_KINDS = [
  "damaged",
  "missing",
  "wrong_item",
  "expired",
  "poor_quality",
  "other",
] as const;

export const ORDER_PROBLEM_KIND_LABELS: Readonly<Record<OrderProblemKind, string>> = {
  damaged: "Damaged or leaking",
  missing: "Missing from the bag",
  wrong_item: "Wrong item",
  expired: "Expired or near expiry",
  poor_quality: "Not fresh or poor quality",
  other: "Something else",
};

export const ORDER_PROBLEM_REMEDIES = ["replacement", "wallet", "refund"] as const;

export const ORDER_PROBLEM_REMEDY_LABELS: Readonly<Record<OrderProblemRemedy, string>> = {
  replacement: "Send a replacement",
  wallet: "Credit my wallet",
  refund: "Refund my money",
};

export const ORDER_PROBLEM_STATUSES = ["open", "approved", "rejected"] as const;

export const ORDER_PROBLEM_STATUS_LABELS: Readonly<Record<OrderProblemStatus, string>> = {
  open: "Being reviewed",
  approved: "Approved",
  rejected: "Not approved",
};

/** Where the money of an approved problem stands, as the customer sees it. */
export const ORDER_PROBLEM_REFUND_STATES = [
  "none",
  "credited",
  "processing",
  "refunded",
  "failed",
  "cash_given",
] as const;

export const ORDER_PROBLEM_REFUND_STATE_LABELS: Readonly<Record<OrderProblemRefundState, string>> =
  {
    none: "No refund",
    credited: "Added to your wallet",
    processing: "Refund on its way",
    refunded: "Refunded",
    failed: "Refund delayed — the shop is on it",
    cash_given: "Refunded in cash",
  };

/** Photos sent with one report. */
export const MAX_ORDER_PROBLEM_PHOTOS = 4;

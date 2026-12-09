/**
 * Zod-free constants of `schemas/order-schedules.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/order-schedules.ts` re-exports them.
 */
import type {
  OrderScheduleFrequency,
  OrderScheduleRunOutcome,
  OrderScheduleStatus,
} from "../schemas/order-schedules";

export const ORDER_SCHEDULE_FREQUENCIES = ["once", "weekly", "fortnightly", "monthly"] as const;

export const ORDER_SCHEDULE_FREQUENCY_LABELS: Readonly<Record<OrderScheduleFrequency, string>> = {
  once: "Once",
  weekly: "Every week",
  fortnightly: "Every two weeks",
  monthly: "Every month",
};

export const ORDER_SCHEDULE_STATUSES = ["active", "paused", "ended", "cancelled"] as const;

export const ORDER_SCHEDULE_STATUS_LABELS: Readonly<Record<OrderScheduleStatus, string>> = {
  active: "Active",
  paused: "Paused",
  ended: "Ended",
  cancelled: "Cancelled",
};

export const ORDER_SCHEDULE_RUN_OUTCOMES = ["placed", "partial", "failed", "skipped"] as const;

export const ORDER_SCHEDULE_RUN_OUTCOME_LABELS: Readonly<Record<OrderScheduleRunOutcome, string>> =
  {
    placed: "Order placed",
    partial: "Placed without some products",
    failed: "Could not be placed",
    skipped: "Skipped",
  };

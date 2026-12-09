/**
 * Zod-free constants of `schemas/credit-mandates.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/credit-mandates.ts` re-exports them.
 */
import type { CreditMandateStatus } from "../schemas/credit-mandates";

/** A month's day that every month has. */
export const MANDATE_LAST_DAY = 28;

export const CREDIT_MANDATE_STATUSES = ["pending", "active", "cancelled", "failed"] as const;

export const CREDIT_MANDATE_STATUS_LABELS: Readonly<Record<CreditMandateStatus, string>> = {
  pending: "Waiting for bKash confirmation",
  active: "Active",
  cancelled: "Cancelled",
  failed: "Not set up",
};

/** Gateways that take auto-debit agreements. */
export const MANDATE_PROVIDERS = ["bkash"] as const;

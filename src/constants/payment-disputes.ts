/**
 * Zod-free constants of `schemas/payment-disputes.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/payment-disputes.ts` re-exports them.
 */
import type { PaymentDisputeReason, PaymentDisputeStatus } from "../schemas/payment-disputes";

/** Evidence files sent with one answer. */
export const MAX_DISPUTE_EVIDENCE_FILES = 10;

export const PAYMENT_DISPUTE_STATUSES = ["open", "responded", "won", "lost"] as const;

export const PAYMENT_DISPUTE_STATUS_LABELS: Readonly<Record<PaymentDisputeStatus, string>> = {
  open: "Open",
  responded: "Answered, waiting for the acquirer",
  won: "Won",
  lost: "Lost",
};

/** Disputes that still need an answer or an outcome. */
export const LIVE_DISPUTE_STATUSES = ["open", "responded"] as const;

export const PAYMENT_DISPUTE_REASONS = [
  "not_authorised",
  "not_received",
  "duplicate",
  "amount_differs",
  "refund_not_processed",
  "other",
] as const;

export const PAYMENT_DISPUTE_REASON_LABELS: Readonly<Record<PaymentDisputeReason, string>> = {
  not_authorised: "Payer says they did not make it",
  not_received: "Goods not received",
  duplicate: "Paid twice",
  amount_differs: "Charged a different amount",
  refund_not_processed: "Refund promised but not received",
  other: "Other",
};

export const PAYMENT_DISPUTE_OUTCOMES = ["won", "lost"] as const;

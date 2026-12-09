/**
 * Zod-free constants of `schemas/credit-repayments.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/credit-repayments.ts` re-exports them.
 */
import type { CreditTransferClaimStatus } from "../schemas/credit-repayments";

export const CREDIT_TRANSFER_CLAIM_STATUSES = ["pending", "verified", "rejected"] as const;

export const CREDIT_TRANSFER_CLAIM_STATUS_LABELS: Readonly<
  Record<CreditTransferClaimStatus, string>
> = {
  pending: "Waiting for the shop to check",
  verified: "Received",
  rejected: "Not found",
};

/** Where a remote repayment started. */
export const CREDIT_REPAYMENT_SOURCES = ["statement_link", "app"] as const;

// Staff send the statement link now (D-203, coordinator ask) ------------------------------------

/** Longest period a statement sent by staff may cover. */
export const MAX_SENT_STATEMENT_DAYS = 366;

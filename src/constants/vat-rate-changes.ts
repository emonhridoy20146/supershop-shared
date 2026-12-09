/**
 * Zod-free constants of `schemas/vat-rate-changes.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/vat-rate-changes.ts` re-exports them.
 */
import type { VatApprovalSlot } from "../schemas/vat-rate-changes";

export const VAT_RATE_CHANGE_STATUSES = ["pending", "applied", "rejected", "cancelled"] as const;

/** The two approvals a change needs: the VAT officer's and the finance head's. */
export const VAT_APPROVAL_SLOTS = ["vat", "finance"] as const;

export const VAT_APPROVAL_SLOT_LABELS: Record<VatApprovalSlot, string> = {
  vat: "VAT officer",
  finance: "Finance head",
};

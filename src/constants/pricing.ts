/**
 * Zod-free constants of `schemas/pricing.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/pricing.ts` re-exports them.
 */
/** `pending_approval` / `rejected`: AUTH-16 maker-checker (D-188). */
export const PRICE_CHANGE_STATUSES = [
  "scheduled",
  "applied",
  "cancelled",
  "failed",
  "pending_approval",
  "rejected",
] as const;

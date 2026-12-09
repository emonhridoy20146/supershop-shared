/**
 * Zod-free constants of `schemas/open-to-buy.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/open-to-buy.ts` re-exports them.
 */
export const ALLOCATION_PLAN_STATUSES = ["draft", "released", "cancelled"] as const;

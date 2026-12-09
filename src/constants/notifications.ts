/**
 * Zod-free constants of `schemas/notifications.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/notifications.ts` re-exports them.
 */
import type { ApprovalKind } from "../schemas/notifications";

// ADM-02 ----------------------------------------------------------------------------------------

export const APPROVAL_KINDS = [
  "adjustment",
  "destruction",
  "stock_count",
  "purchase_order",
  "transfer",
  "sale_review",
] as const;

export const APPROVAL_KIND_LABELS: Readonly<Record<ApprovalKind, string>> = {
  adjustment: "Stock adjustment",
  destruction: "Destruction of goods",
  stock_count: "Stock count to post",
  purchase_order: "Purchase order",
  transfer: "Transfer to dispatch",
  sale_review: "Offline bill to review",
};

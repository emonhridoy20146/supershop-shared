/**
 * Zod-free constants of `schemas/purchasing.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/purchasing.ts` re-exports them.
 */
import type { PurchaseReturnReason } from "../schemas/purchasing";

export const PURCHASE_ORDER_STATUSES = [
  "draft",
  "approved",
  "partial",
  "received",
  "closed",
  "cancelled",
] as const;

export const GOODS_RECEIPT_STATUSES = ["draft", "posted"] as const;

export const PURCHASE_RETURN_STATUSES = ["draft", "posted"] as const;

export const PURCHASE_RETURN_REASONS = [
  "damaged",
  "expired",
  "wrong_item",
  "excess",
  "quality",
  "other",
] as const;

export const PURCHASE_RETURN_REASON_LABELS: Readonly<Record<PurchaseReturnReason, string>> = {
  damaged: "Damaged",
  expired: "Expired or near expiry",
  wrong_item: "Wrong item delivered",
  excess: "Delivered in excess",
  quality: "Quality problem",
  other: "Other",
};

/** `valid`: a BIN is on record (format checked); `missing`; `mismatch`: Mushak BIN ≠ supplier's. */
export const SUPPLIER_BIN_STATUSES = ["valid", "missing", "mismatch"] as const;

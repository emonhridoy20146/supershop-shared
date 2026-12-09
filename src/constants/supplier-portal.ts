/**
 * Zod-free constants of `schemas/supplier-portal.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/supplier-portal.ts` re-exports them.
 */
import type { PurchaseOrderStatus } from "../schemas/purchasing";

/** Orders the supplier sees: never drafts (they were never sent). */
export const PORTAL_PURCHASE_ORDER_STATUSES = [
  "approved",
  "partial",
  "received",
  "closed",
  "cancelled",
] as const satisfies readonly PurchaseOrderStatus[];

export const PORTAL_STATEMENT_FORMATS = ["pdf", "csv"] as const;

export const SUPPLIER_DOCUMENT_STATES = ["valid", "expiring", "expired", "no_expiry"] as const;

// ---------------------------------------------------------------------------------------------
// AUTH-12 (D-147): a supplier's main portal user manages the supplier's own sub-users.

export const PORTAL_USER_ROLES = ["supplier", "supplier_sales", "supplier_accounts"] as const;

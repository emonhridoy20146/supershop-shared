/**
 * Zod-free constants of `schemas/order-proposals.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/order-proposals.ts` re-exports them.
 */
import type { OrderProposalException, OrderProposalStatus } from "../schemas/order-proposals";

export const ORDER_PROPOSAL_STATUSES = ["open", "converted", "cancelled"] as const;

export const ORDER_PROPOSAL_STATUS_LABELS: Record<OrderProposalStatus, string> = {
  open: "Open",
  converted: "Ordered",
  cancelled: "Cancelled",
};

/** Why a line needs the buyer's eye. */
export const ORDER_PROPOSAL_EXCEPTIONS = [
  "out_of_stock",
  "no_supplier",
  "no_cost",
  "no_sales_history",
  "shelf_life_capped",
  "high_waste",
  "marked_down",
  "large_order",
  "forecast_gap",
  "below_minimum_order",
] as const;

export const ORDER_PROPOSAL_EXCEPTION_LABELS: Record<OrderProposalException, string> = {
  out_of_stock: "Out of stock",
  no_supplier: "No supplier",
  no_cost: "No known cost",
  no_sales_history: "No sales history (ordered to the minimum)",
  shelf_life_capped: "Cut to what sells within its shelf life",
  high_waste: "High waste",
  marked_down: "Marked down recently",
  large_order: "Large order value",
  forecast_gap: "Forecast and sales history disagree",
  below_minimum_order: "Below the supplier's minimum order",
};

/** `auto`: no exception, accepted as proposed; `pending`: flagged and not yet decided. */
export const ORDER_PROPOSAL_DECISIONS = ["auto", "pending", "accepted", "rejected"] as const;

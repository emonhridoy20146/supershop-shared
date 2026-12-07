/**
 * B2B and field sales (B2B-01…08, phase 7): the stored values of the business customer, quote,
 * sales order, challan, beat and visit tables. Request and response schemas are added by task
 * 7.11. Stored values: add new ones, never rename one.
 */

export const QUOTE_STATUSES = [
  "draft",
  "pending_approval",
  "sent",
  "accepted",
  "rejected",
  "expired",
  "converted",
  "cancelled",
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Readonly<Record<QuoteStatus, string>> = {
  draft: "Draft",
  pending_approval: "Waiting for approval",
  sent: "Sent",
  accepted: "Accepted",
  rejected: "Rejected",
  expired: "Expired",
  converted: "Converted to order",
  cancelled: "Cancelled",
};

export const SALES_ORDER_STATUSES = [
  "draft",
  "confirmed",
  "partially_delivered",
  "delivered",
  "closed",
  "cancelled",
] as const;
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number];
export const SALES_ORDER_STATUS_LABELS: Readonly<Record<SalesOrderStatus, string>> = {
  draft: "Draft",
  confirmed: "Confirmed",
  partially_delivered: "Partly delivered",
  delivered: "Delivered",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const CHALLAN_STATUSES = ["issued", "delivered", "cancelled"] as const;
export type ChallanStatus = (typeof CHALLAN_STATUSES)[number];

/** B2B-07: what a field visit ended with. */
export const VISIT_OUTCOMES = ["order", "collection", "no_order", "closed", "not_visited"] as const;
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

export const BEAT_WEEKDAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const;
export type BeatWeekday = (typeof BEAT_WEEKDAYS)[number];

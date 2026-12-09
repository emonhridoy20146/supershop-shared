/**
 * Zod-free constants of `schemas/b2b.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/b2b.ts` re-exports them.
 */
import type {
  BeatWeekday,
  BusinessCustomerStatus,
  BuyerRole,
  ChallanStatus,
  QuoteStatus,
  SalesOrderStatus,
  VisitOutcome,
} from "../schemas/b2b";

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

export const SALES_ORDER_STATUS_LABELS: Readonly<Record<SalesOrderStatus, string>> = {
  draft: "Draft",
  confirmed: "Confirmed",
  partially_delivered: "Partly delivered",
  delivered: "Delivered",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const CHALLAN_STATUSES = ["issued", "delivered", "cancelled"] as const;

/** B2B-07: what a field visit ended with. */
export const VISIT_OUTCOMES = ["order", "collection", "no_order", "closed", "not_visited"] as const;

export const BEAT_WEEKDAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const;

export const CHALLAN_STATUS_LABELS: Readonly<Record<ChallanStatus, string>> = {
  issued: "Issued",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const VISIT_OUTCOME_LABELS: Readonly<Record<VisitOutcome, string>> = {
  order: "Took an order",
  collection: "Collected payment",
  no_order: "No order",
  closed: "Shop closed",
  not_visited: "Not visited",
};

export const BEAT_WEEKDAY_LABELS: Readonly<Record<BeatWeekday, string>> = {
  sat: "Saturday",
  sun: "Sunday",
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
};

/** JavaScript `getUTCDay()` order (0 = Sunday) of each beat weekday. */
export const BEAT_WEEKDAY_INDEX: Readonly<Record<BeatWeekday, number>> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export const BUSINESS_CUSTOMER_STATUSES = ["active", "on_hold", "closed"] as const;

export const BUSINESS_CUSTOMER_STATUS_LABELS: Readonly<Record<BusinessCustomerStatus, string>> = {
  active: "Active",
  on_hold: "On hold",
  closed: "Closed",
};

/** What a company's buyer may do in the business portal (B2B-01, B2B-03). */
export const BUYER_ROLES = ["buyer", "approver", "finance"] as const;

export const BUYER_ROLE_LABELS: Readonly<Record<BuyerRole, string>> = {
  buyer: "Places orders",
  approver: "Places and approves orders, sees accounts",
  finance: "Sees invoices, statements and payments",
};

export const QUOTE_ACTIONS = [
  "submit",
  "approve",
  "reject",
  "send",
  "accept",
  "decline",
  "cancel",
] as const;

export const SALES_ORDER_ACTIONS = ["confirm", "close", "cancel"] as const;

/** Longest order sheet a business buyer may paste or upload on the portal, in characters. */
export const PORTAL_SHEET_MAX_CHARS = 200_000;

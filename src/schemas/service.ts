/**
 * Customer service (SVC-01…08, phase 7): the stored values of the ticket, warranty-service and
 * recall tables. Request and response schemas are added by task 7.15.
 * Stored values: add new ones, never rename one.
 */

export const TICKET_STATUSES = [
  "open",
  "in_progress",
  "waiting_customer",
  "resolved",
  "closed",
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  open: "Open",
  in_progress: "In progress",
  waiting_customer: "Waiting for the customer",
  resolved: "Resolved",
  closed: "Closed",
};
export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export const TICKET_CHANNELS = [
  "counter",
  "phone",
  "storefront",
  "sms",
  "email",
  "whatsapp",
] as const;
export type TicketChannel = (typeof TICKET_CHANNELS)[number];
export const TICKET_CATEGORIES = [
  "order_issue",
  "product_quality",
  "refund",
  "warranty",
  "billing",
  "delivery",
  "complaint",
  "other",
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

/** SVC-04 */
export const WARRANTY_SERVICE_STATUSES = [
  "received",
  "sent_to_supplier",
  "repaired",
  "replaced",
  "rejected",
  "returned_to_customer",
] as const;
export type WarrantyServiceStatus = (typeof WARRANTY_SERVICE_STATUSES)[number];

/** SVC-05 */
export const RECALL_STATUSES = ["open", "closed"] as const;
export type RecallStatus = (typeof RECALL_STATUSES)[number];

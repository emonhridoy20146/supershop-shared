/**
 * Zod-free constants of `schemas/service.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/service.ts` re-exports them.
 */
import type {
  RecallAuthority,
  RecallPublicChannel,
  RecallSeverity,
  RecallStatus,
  TicketActionType,
  TicketCategory,
  TicketChannel,
  TicketMessageKind,
  TicketPriority,
  TicketResolution,
  TicketSla,
  TicketStatus,
  WarrantyServiceStatus,
} from "../schemas/service";

export const TICKET_STATUSES = [
  "open",
  "in_progress",
  "waiting_customer",
  "resolved",
  "closed",
] as const;

export const TICKET_STATUS_LABELS: Readonly<Record<TicketStatus, string>> = {
  open: "Open",
  in_progress: "In progress",
  waiting_customer: "Waiting for the customer",
  resolved: "Resolved",
  closed: "Closed",
};

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export const TICKET_CHANNELS = [
  "counter",
  "phone",
  "storefront",
  "sms",
  "email",
  "whatsapp",
  // D-182: the Android ordering app
  "app",
] as const;

export const TICKET_CATEGORIES = [
  "order_issue",
  "product_quality",
  "refund",
  "warranty",
  "billing",
  "delivery",
  "complaint",
  "other",
  // D-182 (SVC-01)
  "missing_item",
] as const;

/** SVC-04 */
export const WARRANTY_SERVICE_STATUSES = [
  "received",
  "sent_to_supplier",
  "repaired",
  "replaced",
  "rejected",
  "returned_to_customer",
] as const;

/** SVC-05 */
export const RECALL_STATUSES = ["open", "closed"] as const;

// Labels ----------------------------------------------------------------------------------------

export const TICKET_PRIORITY_LABELS: Readonly<Record<TicketPriority, string>> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const TICKET_CHANNEL_LABELS: Readonly<Record<TicketChannel, string>> = {
  counter: "At the counter",
  phone: "Phone",
  storefront: "Web shop",
  sms: "SMS",
  email: "E-mail",
  whatsapp: "WhatsApp",
  app: "Mobile app",
};

export const TICKET_CATEGORY_LABELS: Readonly<Record<TicketCategory, string>> = {
  order_issue: "Problem with an order",
  product_quality: "Product quality",
  refund: "Refund request",
  warranty: "Warranty",
  billing: "Billing",
  delivery: "Delivery",
  complaint: "Complaint",
  other: "Other",
  missing_item: "Missing item",
};

export const WARRANTY_SERVICE_STATUS_LABELS: Readonly<Record<WarrantyServiceStatus, string>> = {
  received: "Received from the customer",
  sent_to_supplier: "Sent to the supplier",
  repaired: "Repaired",
  replaced: "Replaced",
  rejected: "Rejected",
  returned_to_customer: "Returned to the customer",
};

export const RECALL_STATUS_LABELS: Readonly<Record<RecallStatus, string>> = {
  open: "Open — stock blocked",
  closed: "Closed",
};

/** Channels a customer uses to open a ticket themselves. */
export const CUSTOMER_TICKET_CHANNELS = ["storefront", "app"] as const;

/**
 * SVC-06 (D-219): channels whose complaints are online complaints under the statutory response
 * deadline (as is any ticket about an online order). The stricter reading of the Digital
 * Commerce guidelines: every remote written channel counts.
 */
export const ONLINE_COMPLAINT_CHANNELS = [
  "storefront",
  "app",
  "whatsapp",
  "email",
  "sms",
] as const satisfies readonly TicketChannel[];

/** The law's longest time to the first response to an online complaint. */
export const STATUTORY_RESPONSE_MAX_HOURS = 72;

/** True when the ticket falls under the statutory response deadline. */
export function isOnlineComplaint(ticket: {
  readonly channel: TicketChannel;
  readonly orderId: string | null;
}): boolean {
  return (
    ticket.orderId !== null ||
    (ONLINE_COMPLAINT_CHANNELS as readonly TicketChannel[]).includes(ticket.channel)
  );
}

export const DEFAULT_TICKET_SLA: TicketSla = {
  firstResponse: { low: 48, normal: 24, high: 8, urgent: 2 },
  resolution: { low: 168, normal: 72, high: 48, urgent: 24 },
};

/** Where a ticket may move next; `closed` is final. */
export const TICKET_TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  open: ["in_progress", "waiting_customer", "resolved"],
  in_progress: ["waiting_customer", "resolved"],
  waiting_customer: ["in_progress", "resolved"],
  resolved: ["in_progress", "closed"],
  closed: [],
};

export const TICKET_RESOLUTIONS = [
  "refunded",
  "replaced",
  "credited",
  "repaired",
  "explained",
  "no_fault_found",
  "duplicate",
  "rejected",
  "other",
] as const;

export const TICKET_RESOLUTION_LABELS: Readonly<Record<TicketResolution, string>> = {
  refunded: "Refunded",
  replaced: "Replaced",
  credited: "Credited to the wallet",
  repaired: "Repaired",
  explained: "Explained, no action needed",
  no_fault_found: "No fault found",
  duplicate: "Duplicate request",
  rejected: "Request rejected",
  other: "Other",
};

export const TICKET_MESSAGE_KINDS = ["note", "reply", "customer"] as const;

export const TICKET_MESSAGE_KIND_LABELS: Readonly<Record<TicketMessageKind, string>> = {
  note: "Internal note",
  reply: "Reply to the customer",
  customer: "From the customer",
};

/** SVC-03 linked actions. */
export const TICKET_ACTION_TYPES = [
  "refund",
  "replacement_order",
  "wallet_credit",
  "supplier_claim",
] as const;

export const TICKET_ACTION_TYPE_LABELS: Readonly<Record<TicketActionType, string>> = {
  refund: "Refund",
  replacement_order: "Replacement",
  wallet_credit: "Wallet credit",
  supplier_claim: "Supplier claim",
};

/** The documents each linked action may point at (made through their own screens). */
export const TICKET_ACTION_REFS = {
  refund: ["sale_return", "payment_refund"],
  replacement_order: ["online_order", "sale"],
  wallet_credit: [],
  supplier_claim: ["supplier_claim"],
} as const satisfies Readonly<Record<TicketActionType, readonly string[]>>;

export const TICKET_ACTION_REF_TYPES = [
  "sale_return",
  "payment_refund",
  "online_order",
  "sale",
  "supplier_claim",
] as const;

/** SVC-06: `any` online complaints; `due` still waiting for a first reply; `breached` late. */
export const TICKET_STATUTORY_FILTERS = ["any", "due", "breached"] as const;

// Warranty service (SVC-04) ---------------------------------------------------------------------

/** Where a warranty job may move next; `returned_to_customer` is final. */
export const WARRANTY_SERVICE_TRANSITIONS: Readonly<
  Record<WarrantyServiceStatus, readonly WarrantyServiceStatus[]>
> = {
  received: ["sent_to_supplier", "repaired", "replaced", "rejected"],
  sent_to_supplier: ["repaired", "replaced", "rejected"],
  repaired: ["returned_to_customer"],
  replaced: ["returned_to_customer"],
  rejected: ["returned_to_customer"],
  returned_to_customer: [],
};

// Product recall (SVC-05) -----------------------------------------------------------------------

export const RECALL_SEVERITIES = ["critical", "serious", "minor"] as const;

export const RECALL_SEVERITY_LABELS: Readonly<Record<RecallSeverity, string>> = {
  critical: "Critical — risk to health or life",
  serious: "Serious",
  minor: "Minor",
};

// Recall notices to the authority and the public (SVC-08) -----------------------------------------

export const RECALL_DISCLOSURE_KINDS = ["authority", "public"] as const;

/** Bodies a recall is reported to: food safety, standards, drugs, consumer rights. */
export const RECALL_AUTHORITIES = ["bfsa", "bsti", "dgda", "dncrp", "other"] as const;

export const RECALL_AUTHORITY_LABELS: Readonly<Record<RecallAuthority, string>> = {
  bfsa: "Bangladesh Food Safety Authority",
  bsti: "Bangladesh Standards and Testing Institution",
  dgda: "Directorate General of Drug Administration",
  dncrp: "Directorate of National Consumer Rights Protection",
  other: "Other authority",
};

export const RECALL_AUTHORITY_METHODS = [
  "letter",
  "email",
  "portal",
  "phone",
  "in_person",
] as const;

export const RECALL_PUBLIC_CHANNELS = [
  "newspaper",
  "website",
  "in_store",
  "social_media",
  "sms_broadcast",
  "press_release",
  "other",
] as const;

export const RECALL_PUBLIC_CHANNEL_LABELS: Readonly<Record<RecallPublicChannel, string>> = {
  newspaper: "Newspaper",
  website: "Website",
  in_store: "Notice in the shops",
  social_media: "Social media",
  sms_broadcast: "SMS to all customers",
  press_release: "Press release",
  other: "Other",
};

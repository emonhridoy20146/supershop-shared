/**
 * Zod-free constants of `schemas/edi.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/edi.ts` re-exports them.
 */
import type { EdiDocumentType, EdiFormat, EdiMessageStatus } from "../schemas/edi";

export const EDI_FORMATS = ["json", "edifact"] as const;

export const EDI_FORMAT_LABELS: Readonly<Record<EdiFormat, string>> = {
  json: "JSON (SuperShop canonical)",
  edifact: "UN/EDIFACT (EANCOM D.96A)",
};

/** What the shop sends. */
export const EDI_OUTBOUND_TYPES = ["order", "order_cancel", "receipt_advice"] as const;

/** What the supplier sends. */
export const EDI_INBOUND_TYPES = ["order_response", "asn", "invoice"] as const;

export const EDI_DOCUMENT_TYPES = [...EDI_OUTBOUND_TYPES, ...EDI_INBOUND_TYPES] as const;

export const EDI_DOCUMENT_TYPE_LABELS: Readonly<Record<EdiDocumentType, string>> = {
  order: "Purchase order (ORDERS)",
  order_cancel: "Order cancellation (ORDERS, cancel)",
  receipt_advice: "Receipt advice (RECADV)",
  order_response: "Order response (ORDRSP)",
  asn: "Despatch advice / ASN (DESADV)",
  invoice: "Invoice (INVOIC)",
};

/** The EDIFACT message of each document type. */
export const EDIFACT_MESSAGE_TYPES: Readonly<Record<EdiDocumentType, string>> = {
  order: "ORDERS",
  order_cancel: "ORDERS",
  receipt_advice: "RECADV",
  order_response: "ORDRSP",
  asn: "DESADV",
  invoice: "INVOIC",
};

export const EDI_DIRECTIONS = ["in", "out"] as const;

/**
 * Outbound: `pending` (waiting to be pushed, or to be pulled) → `delivered` (2xx from the
 * supplier) → `acknowledged` (the supplier confirmed it); `failed` retries, `gave_up` stops.
 * Inbound: `accepted` (the document was created) or `rejected` (with the reason).
 */
export const EDI_MESSAGE_STATUSES = [
  "pending",
  "delivered",
  "failed",
  "gave_up",
  "acknowledged",
  "accepted",
  "rejected",
] as const;

export const EDI_MESSAGE_STATUS_LABELS: Readonly<Record<EdiMessageStatus, string>> = {
  pending: "Waiting",
  delivered: "Delivered",
  failed: "Failed, will retry",
  gave_up: "Gave up",
  acknowledged: "Acknowledged",
  accepted: "Accepted",
  rejected: "Rejected",
};

/** `sse_` + 8 lookup characters + `_` + 40 secret characters; only the hash is stored. */
export const EDI_KEY_PREFIX = "sse_";

/** The content type EDIFACT is sent and accepted as (text/plain is accepted too). */
export const EDIFACT_CONTENT_TYPE = "application/edifact";

/** Largest inbound interchange, in bytes. */
export const EDI_MAX_BYTES = 1_000_000;

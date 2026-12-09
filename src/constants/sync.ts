/**
 * Zod-free constants of `schemas/sync.ts` (task 9.1, docs/08-offline-sync.md, D-252): what the
 * desktop POS pushes, what the server answers, and the review flags offline documents raise.
 */

/** Documents a desktop terminal creates offline and pushes, in the order it created them. */
export const SYNC_DOCUMENT_TYPES = [
  "override",
  "shift_open",
  "cash_movement",
  "customer",
  "loyalty_enrolment",
  "sale",
  "sale_return",
  "sale_void",
  "customer_payment",
  "pos_events",
  "shift_close",
  // D-254: a gift card or wallet hold the counter took and did not use
  "stored_value_release",
] as const;
export type SyncDocumentType = (typeof SYNC_DOCUMENT_TYPES)[number];

export const SYNC_DOCUMENT_TYPE_LABELS: Readonly<Record<SyncDocumentType, string>> = {
  override: "Manager approval",
  shift_open: "Shift opened",
  cash_movement: "Cash in / out",
  customer: "New customer",
  loyalty_enrolment: "Loyalty enrolment",
  sale: "Sale",
  sale_return: "Return",
  sale_void: "Void",
  customer_payment: "Credit payment",
  pos_events: "Removed lines and cancelled bills",
  shift_close: "Shift closed",
  stored_value_release: "Gift card or wallet hold given back",
};

/** What the server answers for one pushed document (docs/08 §5). */
export const SYNC_RESULT_STATUSES = ["accepted", "duplicate", "rejected"] as const;
export type SyncResultStatus = (typeof SYNC_RESULT_STATUSES)[number];

/**
 * Why a document was refused. Only malformed or impossible data is refused (docs/08 §5); every
 * business rule a sale made offline breaks is accepted and flagged instead.
 */
export const SYNC_REJECT_REASONS = [
  "payload_mismatch",
  "bad_signature",
  "wrong_terminal",
  "unknown_user",
  "invoice_number_taken",
  "invoice_number_invalid",
  "refused",
] as const;
export type SyncRejectReason = (typeof SYNC_REJECT_REASONS)[number];

export const SYNC_REJECT_REASON_LABELS: Readonly<Record<SyncRejectReason, string>> = {
  payload_mismatch: "Sent again with different content",
  bad_signature: "The document's signature does not match this counter's key",
  wrong_terminal: "The document names another counter",
  unknown_user: "The cashier is not an active user of this branch",
  invoice_number_taken: "Another sale already has this invoice number",
  invoice_number_invalid: "The invoice number is not from this counter's series",
  refused: "The server cannot store it",
};

/** Review flags raised by offline documents (docs/08 §6), for the back-office queue. */
export const SYNC_FLAG_KINDS = [
  "price_mismatch",
  "total_mismatch",
  "negative_stock",
  "credit_over_limit",
  "points_over_balance",
  "product_unsellable",
  "approval_not_used",
  "approval_offline",
  "permission_missing",
  "future_time",
  "time_out_of_order",
  "late_upload",
  "customer_merged",
  "pharmacy",
  "serial_mismatch",
  "rejected",
  "other",
] as const;
export type SyncFlagKind = (typeof SYNC_FLAG_KINDS)[number];

export const SYNC_FLAG_KIND_LABELS: Readonly<Record<SyncFlagKind, string>> = {
  price_mismatch: "Sold at a different price",
  total_mismatch: "Bill total differs from the server's",
  negative_stock: "Stock went below zero",
  credit_over_limit: "Credit over the limit",
  points_over_balance: "Points redeemed over the balance",
  product_unsellable: "Item not sellable at the time",
  approval_not_used: "Approval could not be used",
  approval_offline: "Approved with a PIN at the offline counter",
  permission_missing: "Cashier lacked the permission",
  future_time: "Dated in the future (counter clock)",
  time_out_of_order: "Dated before the counter's last document",
  late_upload: "Uploaded long after it was made",
  customer_merged: "Customer matched to an existing one",
  pharmacy: "Medicine rule",
  serial_mismatch: "Serial missing or not in stock",
  rejected: "Refused by the server",
  other: "Other difference",
};

export const SYNC_FLAG_STATUSES = ["open", "resolved"] as const;
export type SyncFlagStatus = (typeof SYNC_FLAG_STATUSES)[number];

/** How an approval at an offline counter was given (AUTH-17: a supervisor card or the PIN). */
export const OFFLINE_APPROVAL_METHODS = ["pin", "card"] as const;
export type OfflineApprovalMethod = (typeof OFFLINE_APPROVAL_METHODS)[number];

/**
 * D-254: gift cards and the wallet need the server's balance, so a desktop counter takes a hold
 * on the amount while it is online and the sale uses it. An unused hold stops counting after this.
 */
export const STORED_VALUE_HOLD_METHODS = ["gift_card", "store_credit"] as const;
export type StoredValueHoldMethod = (typeof STORED_VALUE_HOLD_METHODS)[number];
export const STORED_VALUE_HOLD_STATUSES = ["held", "used", "released"] as const;
export type StoredValueHoldStatus = (typeof STORED_VALUE_HOLD_STATUSES)[number];
export const STORED_VALUE_HOLD_HOURS = 24;

/** docs/08 §5: at most this many documents in one push. */
export const SYNC_PUSH_MAX_DOCUMENTS = 50;
/**
 * Largest unsent export file the back office uploads (`POST /desktop-terminals/exports`). A signed
 * export cannot be split. Three offline days of a busy counter are about 4 MB; the bound stays
 * under the 25 MB the production proxy accepts (`api/ops/deploy/Caddyfile`).
 */
export const SYNC_EXPORT_MAX_BYTES = 24 * 1024 * 1024;
/** docs/08 §4: the default and the largest page of the change feed. */
export const SYNC_PAGE_DEFAULT = 1000;
export const SYNC_PAGE_MAX = 1000;
/** docs/08 §2: a registration code lives 15 minutes. */
export const SYNC_REGISTRATION_CODE_MINUTES = 15;
/** docs/08 §6: documents more than 10 minutes ahead of the server are flagged. */
export const SYNC_FUTURE_TOLERANCE_MS = 10 * 60_000;
/** docs/08 §7: the counter warns at 24 hours unsent and blocks shift close after 7 days. */
export const SYNC_UNSENT_WARN_HOURS = 24;
export const SYNC_UNSENT_BLOCK_DAYS = 7;
/** Device keys start with this, so a key is never mistaken for a session token (D-252). */
export const DEVICE_KEY_PREFIX = "ssd_";
/** The header that carries the device key on every sync request. */
export const DEVICE_KEY_HEADER = "x-device-key";
/** docs/08 §2: registration codes are 8 characters from an unambiguous alphabet. */
export const REGISTRATION_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const REGISTRATION_CODE_PATTERN =
  /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-?[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;

/** `ABCD-EFGH` (or `abcdefgh`) → `ABCDEFGH`. */
export function normalizeRegistrationCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]/g, "");
}

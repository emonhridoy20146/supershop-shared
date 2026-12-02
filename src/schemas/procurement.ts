/**
 * Procurement and supplier collaboration (SRM-01…11, phase 6): the stored values of the phase-6
 * procurement tables. Request and response schemas come with tasks 6.6–6.9.
 * Stored values: add new ones, never rename one.
 */

/** SRM-01 */
export const REQUISITION_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "ordered",
  "cancelled",
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

/** SRM-02 */
export const RFQ_STATUSES = ["draft", "sent", "closed", "awarded", "cancelled"] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];

/** SRM-03 */
export const SUPPLIER_TERM_TYPES = [
  "base_discount",
  "volume_rebate",
  "listing_fee",
  "promo_fund",
  "payment_discount",
  "display_fee",
] as const;
export type SupplierTermType = (typeof SUPPLIER_TERM_TYPES)[number];

/** SRM-05 */
export const SUPPLIER_CLAIM_TYPES = [
  "damage",
  "expiry",
  "short_supply",
  "price_difference",
  "other",
] as const;
export type SupplierClaimType = (typeof SUPPLIER_CLAIM_TYPES)[number];
export const SUPPLIER_CLAIM_STATUSES = ["raised", "accepted", "rejected", "settled"] as const;
export type SupplierClaimStatus = (typeof SUPPLIER_CLAIM_STATUSES)[number];

/** SRM-07 */
export const ASN_STATUSES = ["submitted", "received", "cancelled"] as const;
export type AsnStatus = (typeof ASN_STATUSES)[number];

/** SRM-08: the supplier's answer to a purchase order. */
export const PO_SUPPLIER_RESPONSES = ["confirmed", "declined", "changes_proposed"] as const;
export type PoSupplierResponse = (typeof PO_SUPPLIER_RESPONSES)[number];

/** SRM-11 */
export const SUPPLIER_PRICE_LIST_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;
export type SupplierPriceListStatus = (typeof SUPPLIER_PRICE_LIST_STATUSES)[number];

/** SRM-09 */
export const STOCK_OWNERSHIPS = ["own", "consignment"] as const;
export type StockOwnership = (typeof STOCK_OWNERSHIPS)[number];

/** SRM-10 */
export const SUPPLIER_DOCUMENT_TYPES = [
  "trade_licence",
  "bin_certificate",
  "tin_certificate",
  "bsti_certificate",
  "agreement",
  "other",
] as const;
export type SupplierDocumentType = (typeof SUPPLIER_DOCUMENT_TYPES)[number];

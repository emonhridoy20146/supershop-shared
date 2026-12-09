/**
 * Zod-free constants of `schemas/legal-holds.ts` (VAT-21, D-241): stored values, labels and
 * limits a client can import without loading zod. `schemas/legal-holds.ts` re-exports them.
 */
import type {
  LegalHoldDocumentType,
  LegalHoldStatus,
  LegalHoldSubject,
} from "../schemas/legal-holds";

/** What a hold covers: everything of the business, or one branch, person or document. */
export const LEGAL_HOLD_SUBJECTS = [
  "business",
  "branch",
  "customer",
  "user",
  "supplier",
  "document",
] as const;

export const LEGAL_HOLD_SUBJECT_LABELS: Readonly<Record<LegalHoldSubject, string>> = {
  business: "Whole business",
  branch: "Branch",
  customer: "Customer",
  user: "Staff member",
  supplier: "Supplier",
  document: "Document",
};

export const LEGAL_HOLD_DOCUMENT_TYPES = [
  "sale",
  "sale_return",
  "order",
  "purchase_order",
  "goods_receipt",
  "supplier_invoice",
  "journal_entry",
  "ticket",
  "consumer_case",
] as const;

export const LEGAL_HOLD_DOCUMENT_TYPE_LABELS: Readonly<Record<LegalHoldDocumentType, string>> = {
  sale: "Sale",
  sale_return: "Sale return",
  order: "Online order",
  purchase_order: "Purchase order",
  goods_receipt: "Goods receipt",
  supplier_invoice: "Supplier invoice",
  journal_entry: "Journal entry",
  ticket: "Service ticket",
  consumer_case: "Consumer case",
};

export const LEGAL_HOLD_STATUSES = ["active", "released"] as const;

export const LEGAL_HOLD_STATUS_LABELS: Readonly<Record<LegalHoldStatus, string>> = {
  active: "Active",
  released: "Released",
};

/** The case, notice or letter number a hold answers. */
export const LEGAL_HOLD_REFERENCE_MAX = 80;
export const LEGAL_HOLD_REASON_MAX = 1000;

/**
 * Document numbers (docs/07-business-rules.md §6). Pure formatting, shared by the API and the
 * offline desktop POS, which issues invoice numbers from its own series.
 *
 * - Terminal series (invoices): `[PREFIX-]{BRANCH}-{TERMINAL}-{FY}-{NNNNNN}` → `MN-C1-2627-000482`
 * - Branch series (everything else): `{PREFIX}-{BRANCH}-{FY}-{NNNNNN}` → `PO-MN-2627-000012`
 *
 * Every series counts per fiscal year (ORG-16): the counter starts again at 1 on the first day of
 * the fiscal year, gapless and never reused within it, and `{FY}` is the fiscal-year code
 * (`fiscalYearOf().code`, `2627` for FY 2026-27). Numbers formatted without a fiscal year keep the
 * older `{YYMM}` stamp of the business date.
 */
import { yymmOf } from "./dates";

/** A fiscal-year code as it appears in a document number. */
export const FISCAL_YEAR_CODE_PATTERN = /^\d{4}$/;

export const DOCUMENT_TYPES = [
  "sale",
  "sale_return",
  "purchase_order",
  "goods_receipt",
  "purchase_return",
  "supplier_payment",
  "customer_payment",
  "transfer",
  "adjustment",
  "stock_count",
  "repack",
  "destruction",
  "journal",
  "online_order",
  "shift",
  "expense",
  "cash_transfer",
  "owner_transaction",
  "vat_credit_note",
  "vat_debit_note",
  "vat_transfer_challan",
  "vat_adjustment",
  "replenishment",
  "pick_list",
  "shipment",
  "gate_pass",
  "requisition",
  "rfq",
  "supplier_claim",
  "funder_claim",
  "debit_note",
  "asn",
  "consignment_settlement",
  "vds_certificate",
  "tds_certificate",
  "payment_batch",
  "production_order",
  "intercompany_invoice",
  // MKT-05/06 (D-169): gift card sales and wallet top-ups/pay-outs
  "stored_value",
  "quote",
  "sales_order",
  "challan",
  // SVC-01, 04, 05 (D-182)
  "ticket",
  "warranty_service",
  "recall",
  // CRD-23 (D-199)
  "credit_month_invoice",
  // ONL-28 (D-209)
  "rider_trip",
  // FRN-03 (D-221)
  "investor_settlement",
  // ADS-01 (D-224)
  "ad_booking",
  // ADS-02 (D-225): the tax invoice for an ad
  "ad_invoice",
  // CUS-14 (D-243)
  "breach_incident",
  "data_request",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** Document types numbered per terminal (so offline terminals never collide). */
export const TERMINAL_DOCUMENT_TYPES = ["sale"] as const satisfies readonly DocumentType[];

export function isTerminalDocumentType(type: DocumentType): boolean {
  return (TERMINAL_DOCUMENT_TYPES as readonly DocumentType[]).includes(type);
}

export const DOCUMENT_TYPE_LABELS: Readonly<Record<DocumentType, string>> = {
  sale: "Sales invoice",
  sale_return: "Sales return",
  purchase_order: "Purchase order",
  goods_receipt: "Goods receipt",
  purchase_return: "Purchase return",
  supplier_payment: "Supplier payment",
  customer_payment: "Customer payment",
  transfer: "Branch transfer",
  adjustment: "Stock adjustment",
  stock_count: "Stock count",
  repack: "Repack",
  destruction: "Destruction record",
  journal: "Journal entry",
  online_order: "Online order",
  shift: "Cashier shift",
  expense: "Expense",
  cash_transfer: "Cash or bank transfer",
  owner_transaction: "Owner drawing or capital",
  vat_credit_note: "VAT credit note",
  vat_debit_note: "VAT debit note",
  vat_transfer_challan: "VAT transfer challan (Mushak-6.5)",
  vat_adjustment: "VAT adjustment",
  replenishment: "Replenishment request",
  pick_list: "Pick list",
  shipment: "Shipment / dispatch note",
  gate_pass: "Gate pass",
  requisition: "Purchase requisition",
  rfq: "Request for quotation",
  supplier_claim: "Supplier claim",
  funder_claim: "Promotion funder claim",
  credit_month_invoice: "Monthly credit invoice",
  rider_trip: "Rider trip",
  investor_settlement: "Investor store settlement",
  ad_booking: "Supplier ad booking",
  ad_invoice: "Ad tax invoice to a supplier",
  breach_incident: "Personal-data breach",
  data_request: "Data request from a customer",
  debit_note: "Debit note to a supplier",
  asn: "Advance shipping notice",
  consignment_settlement: "Consignment settlement",
  vds_certificate: "VDS certificate (Mushak-6.6)",
  tds_certificate: "Tax deduction certificate",
  payment_batch: "Supplier payment batch",
  production_order: "Production order",
  intercompany_invoice: "Inter-company tax invoice (Mushak-6.3)",
  stored_value: "Gift card sale or wallet top-up",
  quote: "Quotation to a business customer",
  sales_order: "B2B sales order",
  challan: "Delivery challan",
  ticket: "Customer service ticket",
  warranty_service: "Warranty service job",
  recall: "Product recall",
};

/** Default prefixes when a series is created; editable per series (ORG-08). */
export const DEFAULT_DOCUMENT_PREFIXES: Readonly<Record<DocumentType, string>> = {
  sale: "",
  sale_return: "SR",
  purchase_order: "PO",
  goods_receipt: "GRN",
  purchase_return: "PR",
  supplier_payment: "SP",
  customer_payment: "CP",
  transfer: "TR",
  adjustment: "ADJ",
  stock_count: "SC",
  repack: "RP",
  destruction: "DS",
  journal: "JV",
  online_order: "ORD",
  shift: "SH",
  expense: "EX",
  cash_transfer: "CT",
  owner_transaction: "OW",
  vat_credit_note: "CN",
  vat_debit_note: "DN",
  vat_transfer_challan: "TC",
  vat_adjustment: "VA",
  replenishment: "RQ",
  pick_list: "PK",
  shipment: "SHP",
  gate_pass: "GP",
  requisition: "REQ",
  rfq: "RFQ",
  supplier_claim: "CLM",
  funder_claim: "FCL",
  credit_month_invoice: "CMI",
  rider_trip: "TRP",
  investor_settlement: "INS",
  ad_booking: "ADB",
  ad_invoice: "ADI",
  breach_incident: "BRC",
  data_request: "DSR",
  debit_note: "DBN",
  asn: "ASN",
  consignment_settlement: "CSG",
  vds_certificate: "VDS",
  tds_certificate: "TDS",
  payment_batch: "PB",
  production_order: "PRD",
  intercompany_invoice: "ICI",
  stored_value: "SV",
  quote: "QT",
  sales_order: "SO",
  challan: "DC",
  ticket: "TKT",
  warranty_service: "WS",
  recall: "RCL",
};

export const DEFAULT_NUMBER_PADDING = 6;
export const SERIES_PREFIX_PATTERN = /^[A-Z0-9]{0,6}$/;

export interface DocumentNumberParts {
  readonly prefix: string;
  readonly branchCode: string;
  readonly terminalCode?: string | null | undefined;
  readonly businessDate: string;
  readonly number: number;
  readonly padding: number;
  /** Fiscal-year code (`2627`); when set it takes the place of the `YYMM` stamp (ORG-16). */
  readonly fiscalYear?: string | undefined;
}

export function formatDocumentNumber(parts: DocumentNumberParts): string {
  const { prefix, branchCode, terminalCode, businessDate, number, padding, fiscalYear } = parts;
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new RangeError(`document number must be a positive integer, got ${number}`);
  }
  if (!SERIES_PREFIX_PATTERN.test(prefix)) throw new RangeError(`invalid prefix: "${prefix}"`);
  if (fiscalYear !== undefined && !FISCAL_YEAR_CODE_PATTERN.test(fiscalYear)) {
    throw new RangeError(`invalid fiscal year code: "${fiscalYear}"`);
  }
  const stamp = yymmOf(businessDate);
  const segments = [
    prefix,
    branchCode,
    terminalCode ?? "",
    fiscalYear ?? stamp,
    String(number).padStart(padding, "0"),
  ];
  return segments.filter((segment) => segment !== "").join("-");
}

/**
 * Document numbers (docs/07-business-rules.md §6). Pure formatting, shared by the API and the
 * offline desktop POS, which issues invoice numbers from its own series.
 *
 * - Terminal series (invoices): `[PREFIX-]{BRANCH}-{TERMINAL}-{YYMM}-{NNNNNN}` → `MN-C1-2612-000482`
 * - Branch series (everything else): `{PREFIX}-{BRANCH}-{YYMM}-{NNNNNN}` → `PO-MN-2612-000012`
 *
 * The counter is gapless per series and never reused; `YYMM` is only a readable stamp from the
 * business date and does not restart the counter.
 */
import { yymmOf } from "./dates";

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
}

export function formatDocumentNumber(parts: DocumentNumberParts): string {
  const { prefix, branchCode, terminalCode, businessDate, number, padding } = parts;
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new RangeError(`document number must be a positive integer, got ${number}`);
  }
  if (!SERIES_PREFIX_PATTERN.test(prefix)) throw new RangeError(`invalid prefix: "${prefix}"`);
  const segments = [
    prefix,
    branchCode,
    terminalCode ?? "",
    yymmOf(businessDate),
    String(number).padStart(padding, "0"),
  ];
  return segments.filter((segment) => segment !== "").join("-");
}

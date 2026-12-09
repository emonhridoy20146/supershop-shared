/**
 * Supplier bills in the portal and the back office (task 6.E7, D-152): the supplier's invoice
 * against a goods receipt (SUP-17), the three-way match of order, receipt and invoice with ageing
 * by credit term and the expected payment date (SUP-08), and the receiving outcome per receipt
 * (SUP-07).
 */
import { z } from "zod";

import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import type { LabelIssue } from "./receiving";
import {
  AGEING_BUCKETS,
  BILL_MATCH_STATUSES,
  SUPPLIER_INVOICE_STATUSES,
  type BILL_MATCH_ISSUES,
  type MUSHAK_ACCEPTANCE,
  type SUPPLIER_INVOICE_SOURCES,
} from "../constants/supplier-bills";
export {
  AGEING_BUCKETS,
  AGEING_BUCKET_LABELS,
  BILL_MATCH_ISSUES,
  BILL_MATCH_ISSUE_LABELS,
  BILL_MATCH_STATUSES,
  MUSHAK_ACCEPTANCE,
  SUPPLIER_INVOICE_SOURCES,
  SUPPLIER_INVOICE_STATUSES,
  ageing,
  ageingSummary,
  billMatch,
  billOpenPaisa,
  expectedPaymentDate,
} from "../constants/supplier-bills";
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];
export type SupplierInvoiceSource = (typeof SUPPLIER_INVOICE_SOURCES)[number];

/** The supplier's invoice (bill) for one posted goods receipt, as the supplier states it. */
export const submitSupplierInvoiceBodySchema = z.strictObject({
  id: idSchema,
  goodsReceiptId: idSchema,
  invoiceNo: textSchema(40),
  invoiceDate: businessDateSchema,
  /** Before VAT. */
  subtotalPaisa: nonNegativePaisaSchema,
  vatPaisa: nonNegativePaisaSchema,
  /** The supplier's Mushak-6.3 number, when VAT-registered. */
  mushakNo: nullableTextSchema(40).default(null),
  /** A scan of the invoice (an uploaded file of purpose `supplier_document`). */
  fileId: idSchema.nullable().default(null),
  note: nullableTextSchema(500).default(null),
});
export type SubmitSupplierInvoiceBody = z.input<typeof submitSupplierInvoiceBodySchema>;

export const decideSupplierInvoiceBodySchema = z
  .strictObject({
    decision: z.enum(["accept", "dispute"]),
    note: nullableTextSchema(500).default(null),
  })
  .refine((body) => body.decision === "accept" || body.note !== null, {
    error: "Say what is wrong with the invoice",
    path: ["note"],
  });

export const supplierInvoiceListQuerySchema = listQuerySchema({
  sort: ["invoiceDate", "createdAt"],
  defaultSort: "-invoiceDate",
  filters: {
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    goodsReceiptId: idSchema.optional(),
    status: z.enum(SUPPLIER_INVOICE_STATUSES).optional(),
  },
});

export interface SupplierInvoiceDto {
  readonly id: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly goodsReceipt: {
    readonly id: string;
    readonly number: string;
    readonly totalPaisa: number;
  };
  readonly invoiceNo: string;
  readonly invoiceDate: string;
  readonly subtotalPaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
  /** Invoice total minus the receipt's total (positive: invoiced more than received). */
  readonly differencePaisa: number;
  readonly mushakNo: string | null;
  readonly fileId: string | null;
  readonly note: string | null;
  readonly source: SupplierInvoiceSource;
  readonly status: SupplierInvoiceStatus;
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly createdAt: string;
}
export type BillMatchStatus = (typeof BILL_MATCH_STATUSES)[number];
export type BillMatchIssue = (typeof BILL_MATCH_ISSUES)[number];

export const matchToleranceSchema = z.strictObject({
  /** How far a receipt cost may exceed the order cost, in basis points of the order cost. */
  costBp: z.int().min(0).max(5000),
  /** How far the invoice total may differ from the receipt total. */
  amountPaisa: z.int().min(0).max(100_000_000),
});
export type MatchTolerance = z.infer<typeof matchToleranceSchema>;

export interface BillMatchLine {
  /** Null when the line is not on the order (or the receipt has no order). */
  readonly orderedQtyMilli: number | null;
  readonly orderCostPaisa: number | null;
  /** Received on this order line by all posted receipts up to and including this one. */
  readonly receivedToDateMilli: number;
  readonly costPaisa: number;
}
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];

export const billListQuerySchema = listQuerySchema({
  sort: ["dueDate", "businessDate"],
  defaultSort: "dueDate",
  filters: {
    supplierId: idSchema.optional(),
    branchId: idSchema.optional(),
    /** Open bills only (default) or every posted receipt. */
    open: z.enum(["true", "false"]).default("true"),
    bucket: z.enum(AGEING_BUCKETS).optional(),
    match: z.enum(BILL_MATCH_STATUSES).optional(),
  },
});

export interface SupplierBillDto {
  readonly goodsReceipt: {
    readonly id: string;
    readonly number: string;
    readonly businessDate: string;
    readonly purchaseOrderNumber: string | null;
  };
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly totalPaisa: number;
  readonly paidPaisa: number;
  readonly returnedPaisa: number;
  readonly openPaisa: number;
  readonly dueDate: string;
  readonly daysOverdue: number;
  readonly bucket: AgeingBucket;
  readonly match: { readonly status: BillMatchStatus; readonly issues: readonly BillMatchIssue[] };
  readonly invoice: {
    readonly id: string;
    readonly invoiceNo: string;
    readonly status: SupplierInvoiceStatus;
    readonly totalPaisa: number;
  } | null;
  readonly scheduled: { readonly batchNumber: string; readonly valueDate: string } | null;
  readonly expectedPaymentDate: string | null;
}

export interface SupplierAgeingDto {
  readonly buckets: Readonly<
    Record<AgeingBucket, { readonly count: number; readonly openPaisa: number }>
  >;
  readonly openPaisa: number;
}
export type MushakAcceptance = (typeof MUSHAK_ACCEPTANCE)[number];

export interface ReceivingOutcomeDto {
  readonly goodsReceiptId: string;
  readonly mushak: {
    readonly status: MushakAcceptance;
    /** Why it was not accepted: no Mushak-6.3, the BIN on it does not match, or no BIN. */
    readonly reason: "mushak_missing" | "bin_mismatch" | "bin_missing" | null;
    readonly mushakNo: string | null;
  };
  readonly lines: readonly {
    readonly lineNo: number;
    readonly sku: string;
    readonly name: string;
    readonly productName: string;
    readonly unitCode: string | null;
    readonly orderedQtyMilli: number | null;
    /** On the delivery note (ASN) this receipt came from. */
    readonly announcedQtyMilli: number | null;
    readonly receivedQtyMilli: number;
    readonly freeQtyMilli: number;
    /** Announced (else still ordered) but not delivered. */
    readonly shortQtyMilli: number;
    readonly acceptedQtyMilli: number;
    readonly quarantinedQtyMilli: number;
    readonly rejectedQtyMilli: number;
    /** Held back for expiry (short-dated or expired on the label). */
    readonly expiryRejectedQtyMilli: number;
    readonly returnedDamagedQtyMilli: number;
    readonly returnedExpiredQtyMilli: number;
    readonly returnedOtherQtyMilli: number;
    readonly labelIssues: readonly LabelIssue[];
    readonly qualityReasons: readonly string[];
  }[];
}

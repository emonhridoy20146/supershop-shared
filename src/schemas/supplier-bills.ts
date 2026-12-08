/**
 * Supplier bills in the portal and the back office (task 6.E7, D-152): the supplier's invoice
 * against a goods receipt (SUP-17), the three-way match of order, receipt and invoice with ageing
 * by credit term and the expected payment date (SUP-08), and the receiving outcome per receipt
 * (SUP-07).
 */
import { z } from "zod";
import { addPaisa, divRoundHalfUp, paisa, subtractPaisa, type Paisa } from "../money";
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

// SUP-17: supplier invoices -----------------------------------------------------------------------

export const SUPPLIER_INVOICE_STATUSES = [
  "submitted",
  "accepted",
  "disputed",
  "withdrawn",
] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

/** `edi`: sent by the supplier's system over EDI (SRM-12, D-213). */
export const SUPPLIER_INVOICE_SOURCES = ["portal", "staff", "edi"] as const;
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

// SUP-08: three-way match, ageing, expected payment ------------------------------------------------

export const BILL_MATCH_STATUSES = ["matched", "variance", "invoice_missing", "no_order"] as const;
export type BillMatchStatus = (typeof BILL_MATCH_STATUSES)[number];

export const BILL_MATCH_ISSUES = [
  "price_above_order",
  "qty_above_order",
  "item_not_ordered",
  "invoice_missing",
  "invoice_amount",
  "invoice_disputed",
] as const;
export type BillMatchIssue = (typeof BILL_MATCH_ISSUES)[number];

export const BILL_MATCH_ISSUE_LABELS: Readonly<Record<BillMatchIssue, string>> = {
  price_above_order: "Cost above the order",
  qty_above_order: "More received than ordered",
  item_not_ordered: "Item not on the order",
  invoice_missing: "No invoice yet",
  invoice_amount: "Invoice differs from the receipt",
  invoice_disputed: "Invoice disputed",
};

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

/** The three-way match of a bill: order ↔ receipt line by line, receipt ↔ invoice in total. */
export function billMatch(input: {
  readonly hasOrder: boolean;
  readonly lines: readonly BillMatchLine[];
  readonly receiptTotalPaisa: number;
  readonly invoice: { readonly totalPaisa: number; readonly status: SupplierInvoiceStatus } | null;
  readonly tolerance: MatchTolerance;
}): { status: BillMatchStatus; issues: BillMatchIssue[] } {
  const issues = new Set<BillMatchIssue>();
  if (input.hasOrder) {
    for (const line of input.lines) {
      if (line.orderedQtyMilli === null || line.orderCostPaisa === null) {
        issues.add("item_not_ordered");
        continue;
      }
      if (line.receivedToDateMilli > line.orderedQtyMilli) issues.add("qty_above_order");
      const ceiling =
        line.orderCostPaisa +
        Number(
          divRoundHalfUp(BigInt(line.orderCostPaisa) * BigInt(input.tolerance.costBp), 10_000n),
        );
      if (line.costPaisa > ceiling) issues.add("price_above_order");
    }
  }
  const invoice = input.invoice && input.invoice.status !== "withdrawn" ? input.invoice : null;
  if (!invoice) issues.add("invoice_missing");
  else if (invoice.status === "disputed") issues.add("invoice_disputed");
  else if (Math.abs(invoice.totalPaisa - input.receiptTotalPaisa) > input.tolerance.amountPaisa) {
    issues.add("invoice_amount");
  }
  const list = BILL_MATCH_ISSUES.filter((issue) => issues.has(issue));
  const status: BillMatchStatus =
    list.length === 0
      ? input.hasOrder
        ? "matched"
        : "no_order"
      : list.length === 1 && list[0] === "invoice_missing"
        ? "invoice_missing"
        : "variance";
  return { status, issues: list };
}

export const AGEING_BUCKETS = ["not_due", "1_30", "31_60", "61_90", "over_90"] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];

export const AGEING_BUCKET_LABELS: Readonly<Record<AgeingBucket, string>> = {
  not_due: "Not yet due",
  "1_30": "1–30 days overdue",
  "31_60": "31–60 days overdue",
  "61_90": "61–90 days overdue",
  over_90: "Over 90 days overdue",
};

function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

/** Days past the due date (0 when not yet due) and the bucket. */
export function ageing(
  dueDate: string,
  today: string,
): { daysOverdue: number; bucket: AgeingBucket } {
  const days = Math.max(0, dayNumber(today) - dayNumber(dueDate));
  const bucket: AgeingBucket =
    days === 0
      ? "not_due"
      : days <= 30
        ? "1_30"
        : days <= 60
          ? "31_60"
          : days <= 90
            ? "61_90"
            : "over_90";
  return { daysOverdue: days, bucket };
}

/**
 * When the supplier can expect the money: the value date of a payment batch that pays the bill,
 * else the due date — never before today, and never while the match has a problem other than a
 * missing invoice, when payment waits for it to be resolved (null).
 */
export function expectedPaymentDate(input: {
  readonly dueDate: string;
  readonly today: string;
  readonly scheduledOn: string | null;
  readonly matchStatus: BillMatchStatus;
}): string | null {
  if (input.scheduledOn) return input.scheduledOn;
  if (input.matchStatus === "variance") return null;
  return input.dueDate < input.today ? input.today : input.dueDate;
}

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

/** Totals open amounts by bucket. */
export function ageingSummary(
  bills: readonly { readonly bucket: AgeingBucket; readonly openPaisa: number }[],
): SupplierAgeingDto {
  const buckets = Object.fromEntries(
    AGEING_BUCKETS.map((bucket) => {
      const rows = bills.filter((bill) => bill.bucket === bucket);
      return [
        bucket,
        {
          count: rows.length,
          openPaisa: addPaisa(paisa(0), ...rows.map((row) => paisa(row.openPaisa))),
        },
      ];
    }),
  ) as Record<AgeingBucket, { count: number; openPaisa: Paisa }>;
  return {
    buckets,
    openPaisa: addPaisa(paisa(0), ...bills.map((bill) => paisa(bill.openPaisa))),
  };
}

/** Open amount of a bill: total less payments and posted returns, never below zero. */
export function billOpenPaisa(total: number, paid: number, returned: number): Paisa {
  const open = subtractPaisa(subtractPaisa(paisa(total), paisa(paid)), paisa(returned));
  return open > 0 ? open : paisa(0);
}

// SUP-07: receiving outcome --------------------------------------------------------------------

export const MUSHAK_ACCEPTANCE = ["accepted", "not_accepted", "not_required"] as const;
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

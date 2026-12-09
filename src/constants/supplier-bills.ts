/**
 * Zod-free constants of `schemas/supplier-bills.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/supplier-bills.ts` re-exports them.
 */
import { addPaisa, divRoundHalfUp, paisa, subtractPaisa, type Paisa } from "../money";
import type {
  AgeingBucket,
  BillMatchIssue,
  BillMatchLine,
  BillMatchStatus,
  MatchTolerance,
  SupplierAgeingDto,
  SupplierInvoiceStatus,
} from "../schemas/supplier-bills";

// SUP-17: supplier invoices -----------------------------------------------------------------------

export const SUPPLIER_INVOICE_STATUSES = [
  "submitted",
  "accepted",
  "disputed",
  "withdrawn",
] as const;

/** `edi`: sent by the supplier's system over EDI (SRM-12, D-213). */
export const SUPPLIER_INVOICE_SOURCES = ["portal", "staff", "edi"] as const;

// SUP-08: three-way match, ageing, expected payment ------------------------------------------------

export const BILL_MATCH_STATUSES = ["matched", "variance", "invoice_missing", "no_order"] as const;

export const BILL_MATCH_ISSUES = [
  "price_above_order",
  "qty_above_order",
  "item_not_ordered",
  "invoice_missing",
  "invoice_amount",
  "invoice_disputed",
] as const;

export const BILL_MATCH_ISSUE_LABELS: Readonly<Record<BillMatchIssue, string>> = {
  price_above_order: "Cost above the order",
  qty_above_order: "More received than ordered",
  item_not_ordered: "Item not on the order",
  invoice_missing: "No invoice yet",
  invoice_amount: "Invoice differs from the receipt",
  invoice_disputed: "Invoice disputed",
};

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

import { describe, expect, it } from "vitest";
import {
  ageing,
  ageingSummary,
  billMatch,
  billOpenPaisa,
  decideSupplierInvoiceBodySchema,
  expectedPaymentDate,
} from "./supplier-bills";

const tolerance = { costBp: 100, amountPaisa: 100 };
const line = {
  orderedQtyMilli: 10_000,
  orderCostPaisa: 10_000,
  receivedToDateMilli: 10_000,
  costPaisa: 10_000,
};

describe("three-way match (SUP-08)", () => {
  it("matches order, receipt and invoice within the tolerances", () => {
    expect(
      billMatch({
        hasOrder: true,
        lines: [{ ...line, costPaisa: 10_100 }],
        receiptTotalPaisa: 101_000,
        invoice: { totalPaisa: 101_100, status: "submitted" },
        tolerance,
      }),
    ).toEqual({ status: "matched", issues: [] });
  });

  it("names every problem, and waits for an invoice", () => {
    expect(
      billMatch({
        hasOrder: true,
        lines: [
          { ...line, costPaisa: 10_101, receivedToDateMilli: 12_000 },
          { orderedQtyMilli: null, orderCostPaisa: null, receivedToDateMilli: 1_000, costPaisa: 5 },
        ],
        receiptTotalPaisa: 100_000,
        invoice: { totalPaisa: 100_101, status: "accepted" },
        tolerance,
      }),
    ).toEqual({
      status: "variance",
      issues: ["price_above_order", "qty_above_order", "item_not_ordered", "invoice_amount"],
    });
    expect(
      billMatch({ hasOrder: true, lines: [line], receiptTotalPaisa: 1, invoice: null, tolerance }),
    ).toEqual({ status: "invoice_missing", issues: ["invoice_missing"] });
    expect(
      billMatch({
        hasOrder: false,
        lines: [line],
        receiptTotalPaisa: 1,
        invoice: { totalPaisa: 1, status: "withdrawn" },
        tolerance,
      }).status,
    ).toBe("invoice_missing");
    expect(
      billMatch({
        hasOrder: false,
        lines: [],
        receiptTotalPaisa: 1,
        invoice: { totalPaisa: 1, status: "disputed" },
        tolerance,
      }),
    ).toEqual({ status: "variance", issues: ["invoice_disputed"] });
    expect(
      billMatch({
        hasOrder: false,
        lines: [],
        receiptTotalPaisa: 1,
        invoice: { totalPaisa: 1, status: "accepted" },
        tolerance,
      }).status,
    ).toBe("no_order");
  });
});

describe("ageing and expected payment (SUP-08)", () => {
  it("buckets by days past the due date", () => {
    expect(ageing("2026-12-03", "2026-12-03")).toEqual({ daysOverdue: 0, bucket: "not_due" });
    expect(ageing("2026-12-10", "2026-12-03").bucket).toBe("not_due");
    expect(ageing("2026-11-03", "2026-12-03")).toEqual({ daysOverdue: 30, bucket: "1_30" });
    expect(ageing("2026-11-02", "2026-12-03").bucket).toBe("31_60");
    expect(ageing("2026-09-04", "2026-12-03").bucket).toBe("61_90");
    expect(ageing("2026-09-03", "2026-12-03").bucket).toBe("over_90");
    const summary = ageingSummary([
      { bucket: "not_due", openPaisa: 100 },
      { bucket: "over_90", openPaisa: 50 },
      { bucket: "over_90", openPaisa: 25 },
    ]);
    expect(summary.buckets.over_90).toEqual({ count: 2, openPaisa: 75 });
    expect(summary.buckets["31_60"]).toEqual({ count: 0, openPaisa: 0 });
    expect(summary.openPaisa).toBe(175);
    expect(billOpenPaisa(1000, 400, 700)).toBe(0);
    expect(billOpenPaisa(1000, 400, 100)).toBe(500);
  });

  it("expects payment on the batch date, else the due date, not before today", () => {
    const base = { dueDate: "2026-12-20", today: "2026-12-03", scheduledOn: null };
    expect(expectedPaymentDate({ ...base, matchStatus: "matched" })).toBe("2026-12-20");
    expect(expectedPaymentDate({ ...base, dueDate: "2026-11-20", matchStatus: "no_order" })).toBe(
      "2026-12-03",
    );
    expect(expectedPaymentDate({ ...base, matchStatus: "variance" })).toBeNull();
    expect(
      expectedPaymentDate({ ...base, scheduledOn: "2026-12-05", matchStatus: "variance" }),
    ).toBe("2026-12-05");
  });

  it("needs a note to dispute an invoice", () => {
    expect(decideSupplierInvoiceBodySchema.safeParse({ decision: "dispute" }).success).toBe(false);
    expect(decideSupplierInvoiceBodySchema.parse({ decision: "accept" })).toEqual({
      decision: "accept",
      note: null,
    });
  });
});

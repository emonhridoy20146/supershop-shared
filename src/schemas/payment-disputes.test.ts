import { describe, expect, it } from "vitest";
import {
  openPaymentDisputeBodySchema,
  paymentDisputeListQuerySchema,
  respondPaymentDisputeBodySchema,
  resolvePaymentDisputeBodySchema,
} from "./payment-disputes";

const id = "0194f1c2-7a3b-7c00-8000-000000000001";

describe("payment disputes (PAY-11, D-203)", () => {
  const open = {
    id,
    intentId: id,
    caseReference: "CB-2026-0042",
    reason: "not_received",
    amountPaisa: 50_000,
    openedOn: "2026-12-01",
    respondBy: "2026-12-08",
  };

  it("needs a deadline on or after the day it opened", () => {
    expect(openPaymentDisputeBodySchema.parse(open).note).toBeNull();
    expect(
      openPaymentDisputeBodySchema.safeParse({ ...open, respondBy: "2026-11-30" }).success,
    ).toBe(false);
    expect(openPaymentDisputeBodySchema.safeParse({ ...open, amountPaisa: 0 }).success).toBe(false);
  });

  it("takes an answer with each evidence file once, and an outcome with a note", () => {
    expect(
      respondPaymentDisputeBodySchema.parse({ response: "Delivered" }).evidenceFileIds,
    ).toEqual([]);
    expect(
      respondPaymentDisputeBodySchema.safeParse({ response: "x", evidenceFileIds: [id, id] })
        .success,
    ).toBe(false);
    expect(resolvePaymentDisputeBodySchema.safeParse({ outcome: "won" }).success).toBe(false);
    expect(
      resolvePaymentDisputeBodySchema.parse({ outcome: "lost", note: "Acquirer decided" })
        .lostPaisa,
    ).toBeUndefined();
  });

  it("filters overdue disputes", () => {
    expect(paymentDisputeListQuerySchema.parse({ overdue: "true" }).overdue).toBe(true);
  });
});

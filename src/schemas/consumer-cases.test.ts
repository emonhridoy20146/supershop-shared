import { describe, expect, it } from "vitest";
import {
  consumerCaseDecisionBodySchema,
  consumerCaseEventBodySchema,
  consumerCasePaymentBodySchema,
  createConsumerCaseBodySchema,
  updateConsumerCaseBodySchema,
} from "./consumer-cases";
import {
  isOnlineComplaint,
  recallDisclosureBodySchema,
  statutoryComplaintReportQuerySchema,
} from "./service";

const id = "01890a5d-ac96-774b-bcce-b302099a8057";

describe("consumer-rights cases (SVC-07)", () => {
  const base = {
    id,
    branchId: id,
    referenceNo: "DNCRP/DHK/2026/118",
    receivedOn: "2026-12-01",
    complainantName: "Rahim Uddin",
    allegation: "Sold expired milk",
  };

  it("defaults to DNCRP and refuses a reply date before the notice", () => {
    expect(createConsumerCaseBodySchema.parse(base)).toMatchObject({
      authority: "dncrp",
      respondBy: null,
      sections: [],
      fileIds: [],
    });
    expect(
      createConsumerCaseBodySchema.safeParse({ ...base, respondBy: "2026-11-30" }).success,
    ).toBe(false);
    expect(
      createConsumerCaseBodySchema.safeParse({ ...base, respondBy: "2026-12-08" }).success,
    ).toBe(true);
  });

  it("needs at least one change on update", () => {
    expect(updateConsumerCaseBodySchema.safeParse({}).success).toBe(false);
    expect(updateConsumerCaseBodySchema.safeParse({ sections: ["45"] }).success).toBe(true);
  });

  it("gives a hearing, and only a hearing, its date", () => {
    const event = { id, occurredOn: "2026-12-03", note: "Letter from AD office" };
    expect(
      consumerCaseEventBodySchema.safeParse({ ...event, kind: "hearing_scheduled" }).success,
    ).toBe(false);
    expect(
      consumerCaseEventBodySchema.safeParse({
        ...event,
        kind: "hearing_scheduled",
        hearingOn: "2026-12-10",
      }).success,
    ).toBe(true);
    expect(
      consumerCaseEventBodySchema.safeParse({ ...event, kind: "note", hearingOn: "2026-12-10" })
        .success,
    ).toBe(false);
  });

  it("checks the fine and the complainant's share", () => {
    const decision = { decidedOn: "2026-12-10", note: "Fined under section 51" };
    expect(
      consumerCaseDecisionBodySchema.safeParse({ ...decision, outcome: "penalised" }).success,
    ).toBe(false);
    expect(
      consumerCaseDecisionBodySchema.safeParse({
        ...decision,
        outcome: "penalised",
        finePaisa: 5_000_000,
        complainantSharePaisa: 1_250_000,
      }).success,
    ).toBe(true);
    expect(
      consumerCaseDecisionBodySchema.safeParse({
        ...decision,
        outcome: "penalised",
        finePaisa: 5_000_000,
        complainantSharePaisa: 6_000_000,
      }).success,
    ).toBe(false);
    expect(
      consumerCaseDecisionBodySchema.safeParse({
        ...decision,
        outcome: "dismissed",
        finePaisa: 5_000_000,
      }).success,
    ).toBe(false);
    expect(
      consumerCaseDecisionBodySchema.safeParse({
        ...decision,
        outcome: "settled",
        compensationPaisa: 200_000,
      }).success,
    ).toBe(true);
  });

  it("needs a payment reference", () => {
    expect(consumerCasePaymentBodySchema.safeParse({ paidOn: "2026-12-12" }).success).toBe(false);
    expect(
      consumerCasePaymentBodySchema.parse({ paidOn: "2026-12-12", reference: "Challan 7781" }),
    ).toMatchObject({ expenseId: null, note: null });
  });
});

describe("statutory online complaints (SVC-06)", () => {
  it("counts remote written channels and any order ticket", () => {
    expect(isOnlineComplaint({ channel: "whatsapp", orderId: null })).toBe(true);
    expect(isOnlineComplaint({ channel: "email", orderId: null })).toBe(true);
    expect(isOnlineComplaint({ channel: "counter", orderId: null })).toBe(false);
    expect(isOnlineComplaint({ channel: "phone", orderId: id })).toBe(true);
  });

  it("needs an ordered report range", () => {
    expect(
      statutoryComplaintReportQuerySchema.safeParse({ from: "2026-12-05", to: "2026-12-01" })
        .success,
    ).toBe(false);
    expect(
      statutoryComplaintReportQuerySchema.safeParse({ from: "2026-12-01", to: "2026-12-05" })
        .success,
    ).toBe(true);
  });
});

describe("recall disclosures (SVC-08)", () => {
  const base = {
    id,
    recipient: "BFSA, Dhaka",
    madeAt: "2026-12-01T10:00:00.000Z",
    summary: "Batch 22 of ghee recalled for rancidity",
  };

  it("needs the authority and method for an authority notice", () => {
    expect(recallDisclosureBodySchema.safeParse({ ...base, kind: "authority" }).success).toBe(
      false,
    );
    expect(
      recallDisclosureBodySchema.safeParse({
        ...base,
        kind: "authority",
        authority: "bfsa",
        method: "letter",
      }).success,
    ).toBe(true);
  });

  it("needs the channel, and nothing else, for a public notice", () => {
    expect(
      recallDisclosureBodySchema.safeParse({ ...base, kind: "public", authority: "bfsa" }).success,
    ).toBe(false);
    expect(
      recallDisclosureBodySchema.safeParse({ ...base, kind: "public", channel: "in_store" })
        .success,
    ).toBe(true);
  });
});

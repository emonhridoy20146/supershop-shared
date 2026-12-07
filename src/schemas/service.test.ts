import { describe, expect, it } from "vitest";
import {
  createRecallBodySchema,
  createTicketBodySchema,
  DEFAULT_TICKET_SLA,
  TICKET_STATUSES,
  TICKET_TRANSITIONS,
  ticketActionBodySchema,
  ticketSlaSchema,
  ticketStatusBodySchema,
  WARRANTY_SERVICE_STATUSES,
  WARRANTY_SERVICE_TRANSITIONS,
} from "./service";

const id = "01890a5d-ac96-774b-bcce-b302099a8057";
const other = "01890a5d-ac96-774b-bcce-b302099a8058";

describe("tickets (SVC-01…03)", () => {
  it("needs someone to reply to", () => {
    const base = {
      id,
      branchId: id,
      channel: "phone",
      category: "complaint",
      subject: "Rotten eggs",
      description: "Half the tray was bad",
    };
    expect(createTicketBodySchema.safeParse(base).success).toBe(false);
    expect(createTicketBodySchema.parse({ ...base, contactPhone: "01711000000" })).toMatchObject({
      priority: "normal",
      customerId: null,
      fileIds: [],
    });
  });

  it("checks the SLA order and keeps the default valid", () => {
    expect(ticketSlaSchema.parse(DEFAULT_TICKET_SLA)).toEqual(DEFAULT_TICKET_SLA);
    const late = {
      ...DEFAULT_TICKET_SLA,
      firstResponse: { ...DEFAULT_TICKET_SLA.firstResponse, urgent: 48 },
    };
    expect(ticketSlaSchema.safeParse(late).success).toBe(false);
  });

  it("needs a resolution code to resolve, and closed is final", () => {
    expect(ticketStatusBodySchema.safeParse({ status: "resolved" }).success).toBe(false);
    expect(
      ticketStatusBodySchema.parse({ status: "resolved", resolutionCode: "refunded" }).note,
    ).toBeNull();
    expect(TICKET_TRANSITIONS.closed).toEqual([]);
    for (const status of TICKET_STATUSES) {
      expect(TICKET_TRANSITIONS[status]).not.toContain(status);
    }
  });

  it("links actions to the right documents", () => {
    const action = { id, note: "Goodwill" };
    expect(
      ticketActionBodySchema.safeParse({ ...action, type: "wallet_credit", amountPaisa: 10_000 })
        .success,
    ).toBe(true);
    expect(ticketActionBodySchema.safeParse({ ...action, type: "wallet_credit" }).success).toBe(
      false,
    );
    expect(
      ticketActionBodySchema.safeParse({
        ...action,
        type: "refund",
        refType: "sale_return",
        refId: other,
      }).success,
    ).toBe(true);
    expect(
      ticketActionBodySchema.safeParse({
        ...action,
        type: "refund",
        refType: "supplier_claim",
        refId: other,
      }).success,
    ).toBe(false);
  });
});

describe("warranty service and recalls (SVC-04, 05)", () => {
  it("only ends once the unit is back with the customer", () => {
    const finals = WARRANTY_SERVICE_STATUSES.filter(
      (status) => WARRANTY_SERVICE_TRANSITIONS[status].length === 0,
    );
    expect(finals).toEqual(["returned_to_customer"]);
    for (const status of WARRANTY_SERVICE_STATUSES) {
      expect(WARRANTY_SERVICE_TRANSITIONS[status]).not.toContain("received");
    }
  });

  it("takes each product and batch once", () => {
    const body = {
      id,
      reason: "Salmonella",
      severity: "critical",
      customerAction: "Do not eat; bring it back for a refund.",
      items: [{ variantId: other, batchNo: "B1" }],
    };
    expect(createRecallBodySchema.parse(body).items).toEqual([{ variantId: other, batchNo: "B1" }]);
    expect(
      createRecallBodySchema.safeParse({ ...body, items: [...body.items, ...body.items] }).success,
    ).toBe(false);
  });
});

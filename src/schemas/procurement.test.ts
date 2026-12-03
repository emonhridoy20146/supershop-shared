import { describe, expect, it } from "vitest";
import {
  createAsnBodySchema,
  createSupplierDocumentBodySchema,
  respondPurchaseOrderBodySchema,
} from "./supplier-portal";
import {
  approveRequisitionBodySchema,
  calendarPeriodOf,
  consignmentPendingQuerySchema,
  createConsignmentSettlementBodySchema,
  createSupplierTermBodySchema,
  volumeRebatePaisa,
  awardRfqBodySchema,
  consolidateRequisitionsBodySchema,
  createRequisitionBodySchema,
  createRfqBodySchema,
  createSupplierPriceListBodySchema,
  quotationBodySchema,
} from "./procurement";
import { createSupplierBodySchema, updateSupplierBodySchema } from "./suppliers";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";
const ID2 = "0194f1c2-7a3b-7c00-8000-000000000002";

describe("procurement schemas (SRM-01, 02, 11)", () => {
  it("lists each product once on a requisition and each line once on an approval", () => {
    const line = { variantId: ID, qtyMilli: 5000 };
    expect(createRequisitionBodySchema.parse({ id: ID, lines: [line] })).toMatchObject({
      neededBy: null,
      lines: [{ note: null }],
    });
    expect(createRequisitionBodySchema.safeParse({ id: ID, lines: [line, line] }).success).toBe(
      false,
    );
    const approval = { itemId: ID, approvedMilli: 0 };
    expect(approveRequisitionBodySchema.safeParse({ lines: [approval] }).success).toBe(true);
    expect(approveRequisitionBodySchema.safeParse({ lines: [approval, approval] }).success).toBe(
      false,
    );
    expect(
      consolidateRequisitionsBodySchema.safeParse({
        requisitionIds: [ID],
        costs: [
          { supplierId: ID, variantId: ID2, costPaisa: 100 },
          { supplierId: ID, variantId: ID2, costPaisa: 200 },
        ],
      }).success,
    ).toBe(false);
  });

  it("invites suppliers once, quotes lines once and awards lines once", () => {
    const rfq = { id: ID, lines: [{ variantId: ID, qtyMilli: 1000 }], supplierIds: [ID, ID2] };
    expect(createRfqBodySchema.safeParse(rfq).success).toBe(true);
    expect(createRfqBodySchema.safeParse({ ...rfq, supplierIds: [ID, ID] }).success).toBe(false);
    const quote = { rfqItemId: ID, costPaisa: 9_900 };
    expect(
      quotationBodySchema.parse({ supplierId: ID, lines: [quote] }).lines[0]?.leadDays,
    ).toBeNull();
    expect(quotationBodySchema.safeParse({ supplierId: ID, lines: [quote, quote] }).success).toBe(
      false,
    );
    expect(
      quotationBodySchema.safeParse({ supplierId: ID, lines: [{ ...quote, costPaisa: 1.5 }] })
        .success,
    ).toBe(false);
    const award = { rfqItemId: ID, supplierId: ID2 };
    expect(awardRfqBodySchema.parse({ lines: [award] }).createOrders).toBe(true);
    expect(awardRfqBodySchema.safeParse({ lines: [award, award] }).success).toBe(false);
  });

  it("needs a date and whole-paisa costs on a price list", () => {
    const list = {
      id: ID,
      supplierId: ID2,
      effectiveFrom: "2027-01-01",
      lines: [{ variantId: ID, costPaisa: 12_345 }],
    };
    expect(createSupplierPriceListBodySchema.safeParse(list).success).toBe(true);
    expect(
      createSupplierPriceListBodySchema.safeParse({ ...list, effectiveFrom: "2027-02-30" }).success,
    ).toBe(false);
    expect(
      createSupplierPriceListBodySchema.safeParse({
        ...list,
        lines: [{ variantId: ID, costPaisa: -1 }],
      }).success,
    ).toBe(false);
  });

  it("checks each trade term's parameters by its type (SRM-03)", () => {
    const term = { id: ID, supplierId: ID2, name: "Volume rebate 2027", validFrom: "2027-01-01" };
    const slabs = [
      { fromPaisa: 0, rateBp: 100 },
      { fromPaisa: 100_000_00, rateBp: 200 },
    ];
    expect(
      createSupplierTermBodySchema.safeParse({
        ...term,
        type: "volume_rebate",
        config: { period: "quarter", slabs },
      }).success,
    ).toBe(true);
    const unordered = createSupplierTermBodySchema.safeParse({
      ...term,
      type: "volume_rebate",
      config: { period: "quarter", slabs: [...slabs].reverse() },
    });
    expect(unordered.error?.issues[0]?.path[0]).toBe("config");
    expect(
      createSupplierTermBodySchema.safeParse({
        ...term,
        type: "listing_fee",
        config: { amountPaisa: 0, period: "once" },
      }).success,
    ).toBe(false);
    expect(
      createSupplierTermBodySchema.safeParse({
        ...term,
        type: "payment_discount",
        config: { rateBp: 200, withinDays: 7 },
        validTo: "2026-12-31",
      }).success,
    ).toBe(false);
  });

  it("recognises whole calendar periods only (SRM-04)", () => {
    expect(calendarPeriodOf("2027-02-01", "2027-02-28")).toBe("month");
    expect(calendarPeriodOf("2028-02-01", "2028-02-29")).toBe("month");
    expect(calendarPeriodOf("2027-04-01", "2027-06-30")).toBe("quarter");
    expect(calendarPeriodOf("2027-01-01", "2027-12-31")).toBe("year");
    expect(calendarPeriodOf("2027-02-01", "2027-04-30")).toBeNull();
    expect(calendarPeriodOf("2027-02-02", "2027-02-28")).toBeNull();
    expect(calendarPeriodOf("2027-02-01", "2027-02-27")).toBeNull();
    expect(calendarPeriodOf("2026-12-01", "2027-01-31")).toBeNull();
  });

  it("applies the highest slab reached to the whole basis, half up (SRM-04)", () => {
    const slabs = [
      { fromPaisa: 50_000_00, rateBp: 100 },
      { fromPaisa: 100_000_00, rateBp: 250 },
    ];
    expect(volumeRebatePaisa(49_999_99, slabs)).toBe(0);
    expect(volumeRebatePaisa(50_000_00, slabs)).toBe(50_000);
    expect(volumeRebatePaisa(120_000_50, slabs)).toBe(300_001);
    expect(volumeRebatePaisa(-5, slabs)).toBe(0);
    expect(volumeRebatePaisa(1_99, [{ fromPaisa: 0, rateBp: 25 }])).toBe(0);
    expect(volumeRebatePaisa(2_00, [{ fromPaisa: 0, rateBp: 25 }])).toBe(1);
  });

  it("needs a reason to decline and a change to propose (SRM-08)", () => {
    expect(respondPurchaseOrderBodySchema.safeParse({ response: "confirmed" }).success).toBe(true);
    expect(respondPurchaseOrderBodySchema.safeParse({ response: "declined" }).success).toBe(false);
    expect(
      respondPurchaseOrderBodySchema.safeParse({ response: "changes_proposed", note: "Price rose" })
        .success,
    ).toBe(false);
    expect(
      respondPurchaseOrderBodySchema.safeParse({
        response: "changes_proposed",
        note: "Price rose",
        lines: [{ itemId: ID, costPaisa: 12_000 }],
      }).success,
    ).toBe(true);
    expect(
      respondPurchaseOrderBodySchema.safeParse({
        response: "confirmed",
        lines: [{ itemId: ID, qtyMilli: 1000 }],
      }).success,
    ).toBe(false);
  });

  it("lists each order line and batch once on an ASN, and checks document dates (SRM-07, 10)", () => {
    const line = { purchaseOrderItemId: ID, qtyMilli: 5000, batchNo: "B1" };
    expect(
      createAsnBodySchema.safeParse({
        id: ID,
        purchaseOrderId: ID2,
        lines: [line, { ...line, batchNo: "B2" }],
      }).success,
    ).toBe(true);
    expect(
      createAsnBodySchema.safeParse({ id: ID, purchaseOrderId: ID2, lines: [line, line] }).success,
    ).toBe(false);
    const document = { id: ID, type: "trade_licence", title: "Trade licence 2027", fileId: ID2 };
    expect(
      createSupplierDocumentBodySchema.safeParse({
        ...document,
        issuedOn: "2027-01-01",
        expiresOn: "2027-12-31",
      }).success,
    ).toBe(true);
    expect(
      createSupplierDocumentBodySchema.safeParse({
        ...document,
        issuedOn: "2027-01-01",
        expiresOn: "2026-12-31",
      }).success,
    ).toBe(false);
  });
});

describe("consignment (SRM-09)", () => {
  it("marks suppliers as consignment only when asked", () => {
    const base = { id: ID, name: "Pran Dairy" };
    expect(createSupplierBodySchema.parse(base).isConsignment).toBe(false);
    expect(createSupplierBodySchema.parse({ ...base, isConsignment: true }).isConsignment).toBe(
      true,
    );
    expect(updateSupplierBodySchema.safeParse({ isConsignment: false }).success).toBe(true);
  });

  it("settles up to an optional day for one supplier and branch", () => {
    const body = createConsignmentSettlementBodySchema.parse({
      id: ID,
      supplierId: ID,
      branchId: ID,
    });
    expect(body).toEqual({ id: ID, supplierId: ID, branchId: ID, note: null, mushak: null });
    expect(
      createConsignmentSettlementBodySchema.safeParse({ ...body, periodTo: "2026-02-30" }).success,
    ).toBe(false);
    expect(consignmentPendingQuerySchema.safeParse({ supplierId: ID }).success).toBe(false);
  });
});

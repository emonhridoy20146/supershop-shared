import { describe, expect, it } from "vitest";
import {
  approveRequisitionBodySchema,
  awardRfqBodySchema,
  consolidateRequisitionsBodySchema,
  createRequisitionBodySchema,
  createRfqBodySchema,
  createSupplierPriceListBodySchema,
  quotationBodySchema,
} from "./procurement";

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
});

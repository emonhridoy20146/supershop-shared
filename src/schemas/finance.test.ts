import { describe, expect, it } from "vitest";
import {
  capitalisedShare,
  createLandedCostBodySchema,
  previewLandedCostBodySchema,
} from "./finance";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";
const ID2 = "0194f1c2-7a3b-7c00-8000-000000000002";

describe("landed cost (FIN-01)", () => {
  it("capitalises the share still on hand and expenses the rest", () => {
    expect(capitalisedShare(10_000, 10_000, 10_000)).toEqual({
      capitalisedPaisa: 10_000,
      expensedPaisa: 0,
    });
    // More on hand than this receipt brought: only the receipt's units count.
    expect(capitalisedShare(10_000, 10_000, 25_000)).toEqual({
      capitalisedPaisa: 10_000,
      expensedPaisa: 0,
    });
    // 3 of 7 left: ৳42.857… rounds half up to ৳42.86.
    expect(capitalisedShare(10_000, 7000, 3000)).toEqual({
      capitalisedPaisa: 4286,
      expensedPaisa: 5714,
    });
    expect(capitalisedShare(10_000, 7000, 0)).toEqual({
      capitalisedPaisa: 0,
      expensedPaisa: 10_000,
    });
    expect(capitalisedShare(10_000, 7000, -2000)).toEqual({
      capitalisedPaisa: 0,
      expensedPaisa: 10_000,
    });
  });

  it("takes a positive amount, a supplier and each weighed line once", () => {
    const body = {
      id: ID,
      goodsReceiptId: ID,
      type: "freight",
      basis: "weight",
      amountPaisa: 120_000,
      supplierId: ID2,
      weights: [{ goodsReceiptItemId: ID, weightMilli: 25_000_000 }],
    };
    expect(createLandedCostBodySchema.parse(body)).toMatchObject({ reference: null });
    expect(createLandedCostBodySchema.safeParse({ ...body, amountPaisa: 0 }).success).toBe(false);
    expect(createLandedCostBodySchema.safeParse({ ...body, supplierId: undefined }).success).toBe(
      false,
    );
    expect(
      previewLandedCostBodySchema.safeParse({
        goodsReceiptId: ID,
        type: "labour",
        basis: "qty",
        amountPaisa: 500,
        weights: [
          { goodsReceiptItemId: ID, weightMilli: 1 },
          { goodsReceiptItemId: ID, weightMilli: 2 },
        ],
      }).success,
    ).toBe(false);
  });
});

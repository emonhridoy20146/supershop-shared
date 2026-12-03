import { describe, expect, it } from "vitest";
import {
  coefficientTotals,
  createVatCoefficientBodySchema,
  updateVatCoefficientBodySchema,
} from "./vat-coefficients";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";
const ID2 = "0194f1c2-7a3b-7c00-8000-000000000002";
const ID3 = "0194f1c2-7a3b-7c00-8000-000000000003";

describe("Mushak-4.3 coefficient (VAT-13)", () => {
  it("adds wastage to each input, then value added, and prices one unit of the batch", () => {
    // 100 loaves: 25 kg flour at ৳60 with 2 % wastage, 1.5 kg sugar at ৳130, labour ৳400, profit ৳300.
    const totals = coefficientTotals({
      outputQtyMilli: 100_000,
      inputs: [
        { qtyMilli: 25_000, wastageBp: 200, unitCostPaisa: 6_000 },
        { qtyMilli: 1_500, wastageBp: 0, unitCostPaisa: 13_000 },
      ],
      valueAdditions: [{ amountPaisa: 40_000 }, { amountPaisa: 30_000 }],
    });
    expect(totals.inputs).toEqual([
      { grossQtyMilli: 25_500, amountPaisa: 153_000 },
      { grossQtyMilli: 1_500, amountPaisa: 19_500 },
    ]);
    expect(totals).toMatchObject({
      inputTotalPaisa: 172_500,
      valueAdditionTotalPaisa: 70_000,
      batchTotalPaisa: 242_500,
      unitPricePaisa: 2_425,
      valueAdditionBp: 2887,
    });
  });

  it("rounds half up on wastage, amounts and the unit price", () => {
    const totals = coefficientTotals({
      outputQtyMilli: 3_000,
      inputs: [{ qtyMilli: 333, wastageBp: 150, unitCostPaisa: 1_001 }],
      valueAdditions: [],
    });
    // 333 × 1.5 % = 4.995 → 5; 338 × 1001 / 1000 = 338.338 → 338; 338 / 3 = 112.67 → 113.
    expect(totals.inputs[0]).toEqual({ grossQtyMilli: 338, amountPaisa: 338 });
    expect(totals.unitPricePaisa).toBe(113);
    expect(totals.valueAdditionBp).toBe(0);
    expect(() => coefficientTotals({ outputQtyMilli: 0, inputs: [], valueAdditions: [] })).toThrow(
      RangeError,
    );
  });

  it("lists each input once and never the item itself", () => {
    const body = {
      id: ID,
      branchId: ID2,
      outputVariantId: ID3,
      outputQtyMilli: 1_000,
      effectiveFrom: "2026-12-01",
      inputs: [{ variantId: ID2, qtyMilli: 500 }],
    };
    expect(createVatCoefficientBodySchema.parse(body)).toMatchObject({
      inputs: [{ wastageBp: 0 }],
      valueAdditions: [],
      note: null,
    });
    expect(
      createVatCoefficientBodySchema.safeParse({
        ...body,
        inputs: [...body.inputs, { variantId: ID2, qtyMilli: 1 }],
      }).success,
    ).toBe(false);
    const content = {
      branchId: ID2,
      outputVariantId: ID3,
      outputQtyMilli: 1_000,
      effectiveFrom: "2026-12-01",
    };
    expect(
      updateVatCoefficientBodySchema.safeParse({
        ...content,
        inputs: [{ variantId: ID3, qtyMilli: 1 }],
      }).success,
    ).toBe(false);
    expect(
      createVatCoefficientBodySchema.safeParse({
        ...body,
        inputs: [{ variantId: ID2, qtyMilli: 500, wastageBp: 5001 }],
      }).success,
    ).toBe(false);
  });
});

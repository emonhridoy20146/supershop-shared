import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_PERMISSIONS } from "../permissions";
import {
  completeProductionOrderBodySchema,
  createProductionPlanBodySchema,
  createRecipeBodySchema,
  ingredientRequirement,
  productionSuggestion,
  recipeCosting,
  weekdayForecast,
  yieldBp,
} from "./production";

const ID = "01936b2e-4b5c-7a8d-9e0f-1a2b3c4d5e6f";
const ID2 = "01936b2e-4b5c-7a8d-9e0f-1a2b3c4d5e70";
const ID3 = "01936b2e-4b5c-7a8d-9e0f-1a2b3c4d5e71";

describe("ingredient requirement", () => {
  it("scales a batch quantity with its expected loss, half up", () => {
    // 2 kg flour for 24 buns, 5 % loss, making 36 buns: 2 × 1.05 × 1.5 = 3.15 kg.
    expect(
      ingredientRequirement({
        qtyPerBatchMilli: 2_000,
        wastageBp: 500,
        batchOutputMilli: 24_000,
        outputMilli: 36_000,
      }),
    ).toBe(3_150);
    // 1 milli-unit for 3 pieces, making 1 piece: 0.333… rounds to 0.
    expect(
      ingredientRequirement({
        qtyPerBatchMilli: 1,
        wastageBp: 0,
        batchOutputMilli: 3_000,
        outputMilli: 1_000,
      }),
    ).toBe(0);
    expect(
      ingredientRequirement({
        qtyPerBatchMilli: 3,
        wastageBp: 0,
        batchOutputMilli: 2_000,
        outputMilli: 1_000,
      }),
    ).toBe(2);
    // Large quantities stay exact (BigInt).
    expect(
      ingredientRequirement({
        qtyPerBatchMilli: 900_000_000_000,
        wastageBp: 5000,
        batchOutputMilli: 1_000,
        outputMilli: 1_000,
      }),
    ).toBe(1_350_000_000_000);
    expect(() =>
      ingredientRequirement({
        qtyPerBatchMilli: 1,
        wastageBp: 0,
        batchOutputMilli: 0,
        outputMilli: 1,
      }),
    ).toThrow(RangeError);
  });
});

describe("recipe costing", () => {
  it("costs a batch and a unit, counting missing costs as zero", () => {
    const costing = recipeCosting({
      batchOutputMilli: 24_000,
      lines: [
        { qtyPerBatchMilli: 2_000, wastageBp: 500, unitCostPaisa: 6_000 }, // 2.1 kg × ৳60
        { qtyPerBatchMilli: 300, wastageBp: 0, unitCostPaisa: 15_000 }, // 0.3 kg × ৳150
        { qtyPerBatchMilli: 24_000, wastageBp: 0, unitCostPaisa: null },
      ],
    });
    expect(costing.lines.map((line) => line.amountPaisa)).toEqual([12_600, 4_500, 0]);
    expect(costing.batchCostPaisa).toBe(17_100);
    expect(costing.unitCostPaisa).toBe(713); // 17 100 ÷ 24 = 712.5 → 713
    expect(costing.missingCosts).toBe(1);
  });

  it("gives the yield in basis points", () => {
    expect(yieldBp(22_000, 24_000)).toBe(9167);
    expect(yieldBp(24_000, 24_000)).toBe(10_000);
    expect(yieldBp(1, 0)).toBeNull();
  });
});

describe("planning", () => {
  it("averages the same weekday over the last weeks", () => {
    const sales = new Map([
      ["2026-11-26", 30_000],
      ["2026-11-19", 20_000],
      ["2026-11-12", 25_000],
      ["2026-11-27", 99_000],
    ]);
    const forecast = weekdayForecast({ targetDate: "2026-12-03", lookbackWeeks: 4, sales });
    expect(forecast.samples.map((sample) => sample.date)).toEqual([
      "2026-11-26",
      "2026-11-19",
      "2026-11-12",
      "2026-11-05",
    ]);
    expect(forecast.forecastMilli).toBe(18_750); // (30 + 20 + 25 + 0) ÷ 4
    expect(() => weekdayForecast({ targetDate: "2026-12-03", lookbackWeeks: 0, sales })).toThrow();
  });

  it("suggests whole batches for what stock and plans do not cover", () => {
    expect(
      productionSuggestion({
        forecastMilli: 40_000,
        safetyBp: 1000,
        onHandMilli: 5_000,
        plannedMilli: 0,
        batchOutputMilli: 24_000,
      }),
    ).toEqual({ needMilli: 39_000, batches: 2, suggestedMilli: 48_000 });
    expect(
      productionSuggestion({
        forecastMilli: 10_000,
        safetyBp: 0,
        onHandMilli: 4_000,
        plannedMilli: 24_000,
        batchOutputMilli: 24_000,
      }),
    ).toEqual({ needMilli: 0, batches: 0, suggestedMilli: 0 });
  });
});

describe("production schemas", () => {
  it("refuses a recipe using its own product or an ingredient twice", () => {
    const recipe = {
      id: ID,
      code: "BUN",
      name: "Milk bun",
      outputVariantId: ID2,
      batchOutputQtyMilli: 24_000,
      items: [{ variantId: ID3, qtyMilli: 2_000 }],
    };
    const parsed = createRecipeBodySchema.parse(recipe);
    expect(parsed.items[0]?.wastageBp).toBe(0);
    expect(parsed.shelfLifeDays).toBeNull();
    expect(
      createRecipeBodySchema.safeParse({ ...recipe, items: [{ variantId: ID2, qtyMilli: 1 }] })
        .success,
    ).toBe(false);
    expect(
      createRecipeBodySchema.safeParse({
        ...recipe,
        items: [...recipe.items, { variantId: ID3, qtyMilli: 5 }],
      }).success,
    ).toBe(false);
    expect(
      createRecipeBodySchema.safeParse({
        ...recipe,
        items: [{ variantId: ID3, qtyMilli: 2_000, wastageBp: 6000 }],
      }).success,
    ).toBe(false);
  });

  it("defaults the rejected quantity and checks the plan ids", () => {
    expect(
      completeProductionOrderBodySchema.parse({ outputQtyMilli: 22_000 }).rejectedQtyMilli,
    ).toBe(0);
    expect(
      createProductionPlanBodySchema.safeParse({
        branchId: ID,
        date: "2026-12-04",
        lines: [
          { id: ID2, recipeId: ID3, qtyMilli: 24_000 },
          { id: ID2, recipeId: ID3, qtyMilli: 24_000 },
        ],
      }).success,
    ).toBe(false);
  });

  it("gives production to the roles that run the kitchen", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.manager).toContain("production.run");
    expect(DEFAULT_ROLE_PERMISSIONS.manager).not.toContain("production.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.category_manager).toContain("production.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.accountant).toContain("production.view");
    expect(DEFAULT_ROLE_PERMISSIONS.accountant).not.toContain("production.run");
  });
});
